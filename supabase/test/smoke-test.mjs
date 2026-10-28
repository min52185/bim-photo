// Supabase 연결 테스트 (설계 v2)
// 실행: node supabase/test/smoke-test.mjs
//
// 먼저 할 것 (supabase/README.md)
//   1. SQL Editor 에서 migrations/002_v2.sql → seed/demo.sql 실행
//   2. Authentication 에 테스트 계정 3개를 만들고, 비밀번호를 .env.local 에 적기
//
// 테스트는 TEST 현장에서만 합니다. 실제 시연 현장(SNOWDON)에는 아무것도 쓰지 않습니다.
// 실행할 때마다 TEST 현장에 테스트 사진 2장이 쌓입니다. 사진은 지울 수 없게 설계했기 때문입니다.

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { randomUUID } from "node:crypto";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "..", "..");
const BUCKET = "photos";
const CODE_RULE = /^[A-HJKMNP-Z2-9]{8}$/;          // 무작위 8자, 0 O 1 I L 제외
const CATEGORY_KEYS = ["시공", "안전", "품질", "시공,안전", "시공,품질", "안전,품질", "시공,안전,품질"];

// ---------- 설정 ----------
function loadEnv() {
  let text;
  try {
    text = readFileSync(join(root, ".env.local"), "utf8");
  } catch {
    console.error("❌ .env.local 이 없습니다. .env.example 을 복사해 값을 채우세요");
    process.exit(1);
  }
  if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
  const env = {};
  for (const line of text.split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z_]+)\s*=\s*(.*?)\s*$/);
    if (m) env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
  return env;
}

const env = loadEnv();
const BASE = (env.SUPABASE_URL || "").replace(/\/+$/, "").replace(/\/rest\/v1$/, "");
const KEY = env.SUPABASE_ANON_KEY || "";
const ACCOUNTS = {
  admin: { email: env.TEST_ADMIN_EMAIL || "kmn@bimphoto.test", password: env.TEST_ADMIN_PASSWORD },
  worker: { email: env.TEST_WORKER_EMAIL || "sjko@bimphoto.test", password: env.TEST_WORKER_PASSWORD },
  outsider: { email: env.TEST_OUTSIDER_EMAIL || "smkang@bimphoto.test", password: env.TEST_OUTSIDER_PASSWORD },
};

if (!BASE || !KEY) {
  console.error("❌ .env.local 에 SUPABASE_URL 과 SUPABASE_ANON_KEY 를 채우세요");
  process.exit(1);
}
const missing = Object.entries(ACCOUNTS).filter(([, a]) => !a.password).map(([k]) => `TEST_${k.toUpperCase()}_PASSWORD`);
if (missing.length) {
  console.error(`❌ .env.local 에 테스트 계정 비밀번호가 없습니다: ${missing.join(", ")}`);
  console.error("   supabase/README.md 의 '처음 설정하기'를 따라 계정을 만들고 비밀번호를 적으세요");
  process.exit(1);
}

// 공개 키. 예전 형식(JWT)이면 Authorization 헤더도 함께
const ANON = KEY.startsWith("eyJ") ? { apikey: KEY, Authorization: `Bearer ${KEY}` } : { apikey: KEY };

// ---------- 요청 도우미 ----------
// as: 생략 = 공개 키 / null = 키 없이 / 세션 객체 = 그 사용자로
async function http(path, { method = "GET", headers = {}, body, as } = {}) {
  const auth = as === null ? {} : as ? { apikey: KEY, Authorization: `Bearer ${as.token}` } : ANON;
  const res = await fetch(BASE + path, { method, headers: { ...auth, ...headers }, body });
  const buf = Buffer.from(await res.arrayBuffer());
  const text = buf.toString("utf8");
  let json;
  try {
    json = JSON.parse(text);
  } catch {}
  return { status: res.status, ok: res.ok, headers: res.headers, buf, text, json };
}

const why = (r) => `HTTP ${r.status} ${String(r.json?.message ?? r.json?.error ?? r.text ?? "").slice(0, 140)}`;
const JSON_HEADERS = { "Content-Type": "application/json" };
const rest = (path, opts) => http(`/rest/v1/${path}`, opts);

async function signIn({ email, password }) {
  const r = await http("/auth/v1/token?grant_type=password", {
    method: "POST",
    headers: { apikey: KEY, ...JSON_HEADERS },
    body: JSON.stringify({ email, password }),
    as: null,
  });
  if (!r.ok) throw new Error(`${email} 로그인 실패 — ${why(r)}`);
  return { email, token: r.json.access_token, id: r.json.user.id };
}

const paths = (siteId, id) => ({
  original_path: `original/${siteId}/${id}.jpg`,
  display_path: `display/${siteId}/${id}.jpg`,
  thumb_path: `thumb/${siteId}/${id}.jpg`,
});

const upload = (as, path, bytes, extra = {}) =>
  http(`/storage/v1/object/${BUCKET}/${path}`, {
    method: "POST",
    headers: { "Content-Type": "image/jpeg", ...extra },
    body: bytes,
    as,
  });

const publicFile = (path) => http(`/storage/v1/object/public/${BUCKET}/${path}`, { as: null });

const insertPhoto = (as, row) =>
  rest("photos", {
    method: "POST",
    headers: { ...JSON_HEADERS, Prefer: "return=minimal" },
    body: JSON.stringify({ taken_at: new Date().toISOString(), work_type: "안전시설", ...row }),
    as,
  });

const readPhoto = async (id) =>
  (await rest(`photos?id=eq.${id}&select=id,status,uploader_id,uploader_name,uploaded_at,category_key`)).json?.[0];

// ---------- 결과 기록 ----------
const results = [];

async function check(label, fn) {
  try {
    const detail = await fn();
    results.push(true);
    console.log(`  ✅ ${label}${detail ? `  (${detail})` : ""}`);
  } catch (e) {
    results.push(false);
    console.log(`  ❌ ${label}\n       → ${e.message}`);
  }
}

function expect(cond, msg) {
  if (!cond) throw new Error(msg);
}

// ---------- 준비 ----------
const jpg = readFileSync(join(here, "test-photo.jpg"));
const s = {}; // 테스트 중에 모으는 값

console.log(`\nSupabase: ${BASE.replace(/https:\/\/(\w{4})\w*/, "https://$1****")}`);

console.log("\n[준비]");

await check("테스트 계정 3개 로그인", async () => {
  for (const [k, acc] of Object.entries(ACCOUNTS)) s[k] = await signIn(acc);
  return Object.values(ACCOUNTS).map((a) => a.email).join(", ");
});
if (!s.worker || !s.admin || !s.outsider) {
  console.log("\n로그인이 안 되면 나머지 테스트를 할 수 없습니다.");
  console.log("Authentication → Users 에 계정이 있는지, 'Auto Confirm User'로 만들었는지, .env.local 비밀번호가 맞는지 확인하세요.");
  process.exit(1);
}

await check("현장 · 공간 데이터 (demo.sql)", async () => {
  const sites = await rest("sites?select=id,code");
  expect(sites.ok, why(sites));
  for (const x of sites.json) s[x.code] = x.id;
  expect(s.SNOWDON && s.TEST && s.OTHER, "SNOWDON · TEST · OTHER 현장이 없습니다 — seed/demo.sql 을 실행하세요");

  const sp = await rest("spaces?select=id,room_number,name,level,unit,building_id&room_number=in.(T101-01,T101-02,O101-01)");
  expect(sp.ok, why(sp));
  for (const x of sp.json) s[x.room_number] = x;
  expect(s["T101-02"] && s["O101-01"], "테스트 공간이 없습니다 — seed/demo.sql 을 실행하세요");
  return "현장 3개, 테스트 공간 확인";
});

// ---------- 현장 웹 흐름 (작성자) ----------
console.log("\n[현장 웹 — 로그인한 작성자]");

await check("소속 현장 자동 결정 (W-02)", async () => {
  const r = await rest(`site_members?select=site_id,role&user_id=eq.${s.worker.id}`, { as: s.worker });
  expect(r.ok, why(r));
  const mine = new Map(r.json.map((x) => [x.site_id, x.role]));
  expect(mine.get(s.TEST) === "member", "TEST 현장 구성원이 아닙니다 — demo.sql 의 소속을 확인하세요");
  return `소속 ${r.json.length}곳`;
});

await check("공종 목록 (W-09)", async () => {
  const r = await rest(`work_types?select=name&site_id=eq.${s.TEST}&order=sort_order`, { as: s.worker });
  expect(r.ok && r.json.length > 0, why(r));
  return `${r.json.length}개 — ${r.json.slice(0, 3).map((x) => x.name).join(", ")} …`;
});

await check("QR 찍기 → 위치 결정 (W-03, W-04)", async () => {
  const space = s["T101-02"];
  const tags = await rest(`location_tags?select=id,code&space_id=eq.${space.id}&kind=eq.qr&active=is.true`, { as: s.worker });
  expect(tags.ok && tags.json.length > 0, `QR 표식이 없습니다 (${why(tags)})`);
  s.tag = tags.json[0];
  expect(CODE_RULE.test(s.tag.code), `QR 코드 형식이 규칙과 다릅니다: ${s.tag.code}`);

  // 웹은 QR에서 읽은 코드만으로 위치를 찾는다
  const found = await rest(`location_tags?select=space_id,site_id&code=eq.${s.tag.code}`, { as: s.worker });
  expect(found.ok && found.json.length === 1 && found.json[0].space_id === space.id, "코드로 공간을 찾지 못했습니다");

  const b = await rest(`buildings?select=name&id=eq.${space.building_id}`);
  return `${b.json[0].name} ${space.level} ${space.unit}호 ${space.name}`;
});

s.id1 = randomUUID();
await check("사진 3종 업로드 (W-14)", async () => {
  for (const p of Object.values(paths(s.TEST, s.id1))) {
    const r = await upload(s.worker, p, jpg);
    expect(r.ok, `${p} — ${why(r)}`);
  }
  return `TEST 현장 폴더`;
});

await check("사진 기록 추가 — 작성자 · 시각 · 상태를 일부러 거짓으로 보내도 저장됨 (W-11)", async () => {
  const r = await insertPhoto(s.worker, {
    id: s.id1,
    site_id: s.TEST,
    space_id: s["T101-02"].id,
    tag_id: s.tag.id,
    is_safety: true,
    note: "연결 테스트 — 안전난간 높이 미달 (가상)",
    ...paths(s.TEST, s.id1),
    // 아래는 서버가 무시하고 다시 채워야 하는 값
    uploader_id: randomUUID(),
    uploader_name: "가짜 이름",
    uploaded_at: "2000-01-01T00:00:00Z",
    status: "resolved",
  });
  expect(r.status === 201, why(r));
});

await check("자동 값은 서버가 채움 (D-17)", async () => {
  const p = await readPhoto(s.id1);
  expect(p, "방금 넣은 사진이 없습니다");
  const prof = await rest(`profiles?select=display_name&user_id=eq.${s.worker.id}`, { as: s.worker });
  const name = prof.json?.[0]?.display_name;
  expect(p.uploader_id === s.worker.id, "작성자 id가 로그인한 사람이 아닙니다");
  expect(p.uploader_name === name && p.uploader_name !== "가짜 이름", `작성자 이름이 ${p.uploader_name}`);
  expect(Date.now() - Date.parse(p.uploaded_at) < 10 * 60 * 1000, `저장 시각이 ${p.uploaded_at}`);
  expect(p.status === "open", `상태가 ${p.status}`);
  expect(p.category_key === "안전", `분류 조합이 ${p.category_key}`);
  return `작성자 "${p.uploader_name}", 상태 open, 분류 안전`;
});

s.id2 = randomUUID();
await check("분류 여러 개 → 조합 이름은 고정 순서 (W-08, D-18)", async () => {
  for (const p of Object.values(paths(s.TEST, s.id2))) {
    const r = await upload(s.worker, p, jpg);
    expect(r.ok, `${p} — ${why(r)}`);
  }
  const r = await insertPhoto(s.worker, {
    id: s.id2,
    site_id: s.TEST,
    space_id: s["T101-02"].id,
    tag_id: s.tag.id,
    is_safety: true,
    is_construction: true,
    work_type: "거푸집",
    note: "연결 테스트 — 시공 + 안전 (가상)",
    ...paths(s.TEST, s.id2),
  });
  expect(r.status === 201, why(r));
  const p = await readPhoto(s.id2);
  expect(p?.category_key === "시공,안전", `분류 조합이 ${p?.category_key}`);
  return "시공,안전";
});

// ---------- 사진 화면 (로그인 안 함 — 3D 보기 · Revit 패널이 같이 씀, D-24) ----------
console.log("\n[사진 화면 — 로그인 안 하고 보기]");

await check("범위로 조회 — 동 · 호 (P-02)", async () => {
  const r = await rest(
    "photo_list?select=id,building_name,level,unit,space_name,category_key,uploader_name,thumb_path" +
      "&site_code=eq.TEST&building_code=eq.T1&unit=eq.101&order=taken_at.desc"
  );
  expect(r.ok, why(r));
  const ids = new Set(r.json.map((x) => x.id));
  expect(ids.has(s.id1) && ids.has(s.id2), "방금 올린 사진이 범위 조회에 없습니다");
  return `테스트동 101호 사진 ${r.json.length}장`;
});

await check("분류 탭 — 조합별 장수의 합 = 전체 (P-04, D-19)", async () => {
  const r = await rest("photo_list?select=category_key&site_code=eq.TEST");
  expect(r.ok, why(r));
  const groups = new Map();
  for (const x of r.json) {
    expect(CATEGORY_KEYS.includes(x.category_key), `규칙에 없는 조합: ${x.category_key}`);
    groups.set(x.category_key, (groups.get(x.category_key) || 0) + 1);
  }
  const sum = [...groups.values()].reduce((a, b) => a + b, 0);
  expect(sum === r.json.length, `합 ${sum} ≠ 전체 ${r.json.length}`);
  const tabs = CATEGORY_KEYS.filter((k) => groups.has(k)).map((k) => `${k} ${groups.get(k)}`);
  return `${tabs.join(" · ")} = 전체 ${r.json.length}`;
});

await check("썸네일을 키 없이 열기 (P-05)", async () => {
  const r = await publicFile(paths(s.TEST, s.id1).thumb_path);
  expect(r.ok && r.buf.equals(jpg), why(r));
  return `${r.headers.get("content-type")}, ${r.buf.length} bytes`;
});

// ---------- 관리자 ----------
console.log("\n[관리자 웹]");

await check("공간 등록 (A-01) — 이미 있는 공간을 다시 등록하면 갱신", async () => {
  const sp = s["T101-01"];
  const r = await rest("rpc/register_spaces", {
    method: "POST",
    headers: JSON_HEADERS,
    body: JSON.stringify({
      p_site_id: s.TEST,
      p_spaces: [{ building_code: "T1", building_name: "테스트동", room_number: sp.room_number, name: sp.name,
                   level: sp.level, unit: sp.unit, space_type: "거실", area_m2: 30 }],
    }),
    as: s.admin,
  });
  expect(r.ok, why(r));
  const x = r.json[0];
  expect(x.spaces_updated === 1 && x.spaces_added === 0 && x.tags_added === 0, JSON.stringify(x));
  return `동 +${x.buildings_added}, 공간 +${x.spaces_added} / 갱신 ${x.spaces_updated}, QR +${x.tags_added}`;
});

// ---------- 막혀야 하는 것 ----------
console.log("\n[막혀야 하는 것]");

await check("로그인 없이 사진 기록 추가", async () => {
  const id = randomUUID();
  const r = await insertPhoto(undefined, { id, site_id: s.TEST, space_id: s["T101-02"].id, is_safety: true, ...paths(s.TEST, id) });
  expect(!r.ok, "로그인 없이 저장됐습니다!");
  return `HTTP ${r.status}`;
});

await check("로그인 없이 QR 표식 읽기", async () => {
  const r = await rest("location_tags?select=code&limit=1");
  expect(!r.ok || r.json.length === 0, "로그인 없이 QR 코드가 보입니다!");
  return r.ok ? "0건" : `HTTP ${r.status}`;
});

await check("로그인 없이 파일 업로드", async () => {
  const r = await upload(undefined, `original/${s.TEST}/${randomUUID()}.jpg`, jpg);
  expect(!r.ok, "로그인 없이 올라갔습니다!");
  return `HTTP ${r.status}`;
});

await check("분류를 하나도 안 고르고 올리기 (W-08)", async () => {
  const id = randomUUID();
  const r = await insertPhoto(s.worker, { id, site_id: s.TEST, space_id: s["T101-02"].id, ...paths(s.TEST, id) });
  expect(!r.ok, "분류 없이 저장됐습니다!");
  return `HTTP ${r.status} ${r.json?.code ?? ""}`.trim();
});

await check("공종을 비우고 올리기 (W-09)", async () => {
  const id = randomUUID();
  const r = await insertPhoto(s.worker, { id, site_id: s.TEST, space_id: s["T101-02"].id, is_quality: true, work_type: " ", ...paths(s.TEST, id) });
  expect(!r.ok, "공종 없이 저장됐습니다!");
  return `HTTP ${r.status} ${r.json?.code ?? ""}`.trim();
});

await check("다른 현장 QR 찍기 (W-04)", async () => {
  const other = await rest(`location_tags?select=code&site_id=eq.${s.OTHER}&limit=1`, { as: s.outsider });
  expect(other.ok && other.json.length === 1, `OTHER 현장 QR을 준비하지 못했습니다 (${why(other)})`);
  const r = await rest(`location_tags?select=space_id&code=eq.${other.json[0].code}`, { as: s.worker });
  expect(r.ok && r.json.length === 0, "다른 현장 QR로 위치가 잡혔습니다!");
  return "찾을 수 없음으로 처리";
});

await check("다른 현장 사람이 이 현장에 올리기 (S-03)", async () => {
  const id = randomUUID();
  const r = await insertPhoto(s.outsider, { id, site_id: s.TEST, space_id: s["T101-02"].id, is_safety: true, ...paths(s.TEST, id) });
  expect(!r.ok, "다른 현장 사람이 올렸습니다!");
  return `HTTP ${r.status} ${r.json?.code ?? ""}`.trim();
});

await check("다른 현장의 공간을 섞어서 올리기 (S-05)", async () => {
  const id = randomUUID();
  const r = await insertPhoto(s.worker, { id, site_id: s.TEST, space_id: s["O101-01"].id, is_safety: true, ...paths(s.TEST, id) });
  expect(!r.ok, "다른 현장 공간에 저장됐습니다!");
  return `HTTP ${r.status} ${r.json?.code ?? ""}`.trim();
});

await check("다른 현장 폴더에 파일 올리기", async () => {
  const r = await upload(s.worker, `original/${s.OTHER}/${randomUUID()}.jpg`, jpg);
  expect(!r.ok, "다른 현장 폴더에 올라갔습니다!");
  return `HTTP ${r.status}`;
});

await check("사진 기록 수정 (S-04)", async () => {
  const r = await rest(`photos?id=eq.${s.id1}`, {
    method: "PATCH",
    headers: { ...JSON_HEADERS, Prefer: "return=representation" },
    body: JSON.stringify({ status: "resolved", note: "고침" }),
    as: s.worker,
  });
  const p = await readPhoto(s.id1);
  expect(p?.status === "open", `수정됐습니다! (${why(r)})`);
  return `HTTP ${r.status}`;
});

await check("사진 기록 삭제 (S-04)", async () => {
  const r = await rest(`photos?id=eq.${s.id1}`, { method: "DELETE", headers: { Prefer: "return=representation" }, as: s.worker });
  expect(await readPhoto(s.id1), `삭제됐습니다! (${why(r)})`);
  return `HTTP ${r.status}`;
});

await check("관리자가 아닌 사람이 공간 등록 (A-01)", async () => {
  const r = await rest("rpc/register_spaces", {
    method: "POST",
    headers: JSON_HEADERS,
    body: JSON.stringify({ p_site_id: s.TEST, p_spaces: [{ building_code: "T1", room_number: "HACK-1", name: "가짜" }] }),
    as: s.worker,
  });
  expect(!r.ok, "작성자가 공간을 등록했습니다!");
  return `HTTP ${r.status}`;
});

await check("사진 파일 덮어쓰기 (N-01)", async () => {
  const path = paths(s.TEST, s.id1).original_path;
  const r = await upload(s.worker, path, Buffer.from("overwrite"), { "x-upsert": "true" });
  const now = await publicFile(path);
  expect(now.buf.equals(jpg), `원본이 바뀌었습니다! (${why(r)})`);
  return `HTTP ${r.status}`;
});

await check("사진 파일 삭제 (N-01)", async () => {
  const path = paths(s.TEST, s.id1).original_path;
  const r = await http(`/storage/v1/object/${BUCKET}/${path}`, { method: "DELETE", as: s.worker });
  const now = await publicFile(path);
  expect(now.ok, `원본이 지워졌습니다! (${why(r)})`);
  return `HTTP ${r.status}`;
});

// ---------- 요약 ----------
const passed = results.filter(Boolean).length;
console.log(`\n결과: ${passed} / ${results.length} 통과`);
if (passed === results.length) {
  console.log("서버 v2 완료 기준 충족 — 구성원은 올리고, 비구성원 · 다른 현장 · 분류 없음 · 수정 · 삭제는 막힙니다.");
}
console.log("\n테스트 사진 2장이 TEST 현장(테스트동 101호 욕실1)에 남았습니다. 시연 현장 SNOWDON에는 영향이 없습니다.");
process.exitCode = passed === results.length ? 0 : 1;
