// Supabase 연결 테스트 (설계 v2 + 서비스 기능 003)
// 실행: node supabase/test/smoke-test.mjs
//
// 먼저 할 것 (supabase/README.md)
//   1. SQL Editor 에서 migrations/002_v2.sql → 003_service.sql → 004_photo_workflow.sql → seed/demo.sql 실행
//   2. Authentication 에 테스트 계정 3개를 만들고, 비밀번호를 .env.local 에 적기
//
// 테스트는 TEST 현장에서만 합니다. 실제 시연 현장(SNOWDON)에는 아무것도 쓰지 않습니다.
// 실행할 때마다 TEST 현장에 테스트 사진 6장이 쌓입니다(1장은 취소 상태). 사진은 지울 수 없게 설계했기 때문입니다.
// 현장 만들기 · 모델 올리기의 성공 경우는 한도(현장 3개, 하루 3번)를 쓰므로 여기서는 하지 않고,
// 내 컴퓨터 PostgreSQL 검증에서 확인합니다. 초대는 TEST 현장에 받지 않은 초대 1개만 남깁니다.

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { randomUUID } from "node:crypto";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "..", "..");
const BUCKET = "photos";
const CODE_RULE = /^[A-HJKMNP-Z2-9]{8}$/;          // 무작위 8자, 0 O 1 I L 제외
const CATEGORIES = ["시공", "안전", "품질", "설비", "감리"];
// 고정 순서로 만든 조합 이름 15개 (데이터 형식 5장)
const CATEGORY_KEYS = Array.from({ length: 31 }, (_, i) => CATEGORIES.filter((_c, bit) => (i + 1) & (1 << bit)).join(","));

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

// 보기도 구성원만 (D-26) — 작성자로 읽음
const readPhoto = async (id) =>
  (await rest(`photos?id=eq.${id}&select=*`, { as: s.worker })).json?.[0];

const rpc = (fn, args, as) => rest(`rpc/${fn}`, { method: "POST", headers: JSON_HEADERS, body: JSON.stringify(args), as });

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
  // 보기는 구성원만이라 각자 자기 현장을 읽음 (kmn: SNOWDON · TEST, smkang: OTHER)
  for (const who of [s.admin, s.outsider]) {
    const sites = await rest("sites?select=id,code", { as: who });
    expect(sites.ok, why(sites));
    for (const x of sites.json) s[x.code] = x.id;
  }
  expect(s.SNOWDON && s.TEST && s.OTHER, "SNOWDON · TEST · OTHER 현장이 없습니다 — seed/demo.sql 을 실행하세요");

  for (const who of [s.admin, s.outsider]) {
    const sp = await rest("spaces?select=id,room_number,name,level,unit,building_id&room_number=in.(T101-01,T101-02,O101-01)", { as: who });
    expect(sp.ok, why(sp));
    for (const x of sp.json) s[x.room_number] = x;
  }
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

  const b = await rest(`buildings?select=name&id=eq.${space.building_id}`, { as: s.worker });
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

// ---------- 사진 화면 (로그인한 구성원 — 3D 보기 · Revit 패널이 같이 씀, D-24 · D-26) ----------
console.log("\n[사진 화면 — 로그인한 구성원]");

await check("범위로 조회 — 동 · 호 (P-02)", async () => {
  const r = await rest(
    "photo_list?select=id,building_name,level,unit,space_name,category_key,uploader_name,thumb_path" +
      "&site_code=eq.TEST&building_code=eq.T1&unit=eq.101&order=taken_at.desc",
    { as: s.worker }
  );
  expect(r.ok, why(r));
  const ids = new Set(r.json.map((x) => x.id));
  expect(ids.has(s.id1) && ids.has(s.id2), "방금 올린 사진이 범위 조회에 없습니다");
  return `테스트동 101호 사진 ${r.json.length}장`;
});

await check("분류 조합 — 규칙에 있는 조합뿐, 조합별 합 = 전체 (S-06)", async () => {
  const r = await rest("photo_list?select=category_key&site_code=eq.TEST", { as: s.worker });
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

await check("썸네일 공개 주소 열기 — 추측할 수 없는 경로 (P-05, D-26)", async () => {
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

await check("빈 값으로 다시 등록해도 호 · 공간종류 유지 (D-41)", async () => {
  const sp = s["T101-01"];
  const r = await rpc("register_spaces", {
    p_site_id: s.TEST,
    p_spaces: [{ building_code: "T1", room_number: sp.room_number, name: sp.name, level: sp.level, unit: "", space_type: "" }],
  }, s.admin);
  expect(r.ok, why(r));
  const read = await rest(`spaces?select=unit,space_type&id=eq.${sp.id}`, { as: s.admin });
  expect(read.json?.[0]?.unit === sp.unit && read.json?.[0]?.space_type === "거실", JSON.stringify(read.json));
  return `호 ${read.json[0].unit}, ${read.json[0].space_type}`;
});

// ---------- 서비스 기능 (7-2, 003_service.sql) ----------
console.log("\n[서비스 — 현장 만들기 · 초대]");

await check("현장 코드 형식이 틀리면 거부 (C-03)", async () => {
  const r = await rpc("create_site", { p_code: "데모!", p_name: "연결 테스트" }, s.outsider);
  expect(!r.ok && /현장 코드는/.test(r.json?.message ?? ""), `만들어졌거나 다른 오류 — ${why(r)}`);
  return `HTTP ${r.status}`;
});

await check("이미 있는 현장 코드는 거부 (C-03)", async () => {
  const r = await rpc("create_site", { p_code: "test", p_name: "연결 테스트" }, s.outsider);
  expect(!r.ok && /이미 쓰고 있는/.test(r.json?.message ?? ""), `만들어졌거나 다른 오류 — ${why(r)}`);
  return r.json.message;
});

const INVITEE = "invitee@bimphoto.test"; // 가입하지 않는 주소. 초대는 받지 않은 채로 남음
await check("초대 링크 만들기 — 다시 만들어도 같은 링크 (A-03)", async () => {
  const a = await rpc("invite_member", { p_site_id: s.TEST, p_email: INVITEE, p_role: "member" }, s.admin);
  expect(a.ok, why(a));
  const b = await rpc("invite_member", { p_site_id: s.TEST, p_email: INVITEE.toUpperCase(), p_role: "member" }, s.admin);
  expect(b.ok && b.json[0].token === a.json[0].token && b.json[0].renewed, `링크가 바뀜 — ${why(b)}`);
  s.inviteToken = a.json[0].token;
  return `${s.inviteToken.slice(0, 6)}…, 7일 유효`;
});

await check("링크로 초대 내용 보기 — 로그인 안 해도 (A-03)", async () => {
  const r = await rpc("get_invitation", { p_token: s.inviteToken });
  expect(r.ok && r.json[0]?.site_code === "TEST" && r.json[0]?.email === INVITEE, why(r));
  return `${r.json[0].site_name} · ${r.json[0].role}`;
});

await check("다른 이메일로 로그인한 사람은 초대를 못 받음 (D-27)", async () => {
  const r = await rpc("accept_invitation", { p_token: s.inviteToken }, s.outsider);
  expect(!r.ok && (r.json?.message ?? "").includes(INVITEE), `받아졌거나 다른 오류 — ${why(r)}`);
  return "이메일이 달라 거부";
});

// ---------- 막혀야 하는 것 ----------
console.log("\n[막혀야 하는 것]");

await check("로그인 없이 현장 · 사진 기록 보기 (D-26)", async () => {
  for (const t of ["sites?select=id", "spaces?select=id", "photo_list?select=id"]) {
    const r = await rest(t);
    expect(!r.ok || r.json.length === 0, `로그인 없이 보입니다! (${t})`);
  }
  return "현장 · 공간 · 사진 모두 안 보임";
});

await check("다른 현장 사람에게 TEST 현장 · 사진이 안 보임 (N-09)", async () => {
  const site = await rest(`sites?select=id&code=eq.TEST`, { as: s.outsider });
  const photos = await rest(`photo_list?select=id&site_code=eq.TEST`, { as: s.outsider });
  expect(site.ok && site.json.length === 0 && photos.ok && photos.json.length === 0, "다른 현장 사람에게 보입니다!");
  return "0건";
});

await check("로그인 없이 저장소 파일 목록 보기 (D-26)", async () => {
  const r = await http(`/storage/v1/object/list/${BUCKET}`, {
    method: "POST",
    headers: JSON_HEADERS,
    body: JSON.stringify({ prefix: `thumb/${s.TEST}`, limit: 5 }),
  });
  expect(!r.ok || (Array.isArray(r.json) && r.json.length === 0), `파일 이름이 보입니다! (${r.json?.length}개)`);
  return r.ok ? "0개" : `HTTP ${r.status}`;
});

await check("작성자가 초대 만들기 (A-03)", async () => {
  const r = await rpc("invite_member", { p_site_id: s.TEST, p_email: "x@bimphoto.test", p_role: "admin" }, s.worker);
  expect(!r.ok, "작성자가 초대를 만들었습니다!");
  return `HTTP ${r.status}`;
});

await check("작성자가 3D 모델 올리기 (V-07)", async () => {
  const id = randomUUID();
  const r = await rest("models", {
    method: "POST",
    headers: { ...JSON_HEADERS, Prefer: "return=minimal" },
    body: JSON.stringify({ id, site_id: s.TEST, name: "가짜.rvt", default_building_code: "T1", object_key: `${s.TEST}_${id}.rvt` }),
    as: s.worker,
  });
  expect(!r.ok, "작성자가 모델을 올렸습니다!");
  return `HTTP ${r.status}`;
});

await check("로그인 없이 현장 만들기 (C-03)", async () => {
  const r = await rpc("create_site", { p_code: "HACK", p_name: "가짜" });
  expect(!r.ok, "로그인 없이 현장이 만들어졌습니다!");
  return `HTTP ${r.status}`;
});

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

// ---------- 감리 · 고치기 · 취소 · 조치 완료 · 긴급 알림 (D-35 ~ D-38) ----------
console.log("\n[감리 · 고치기 · 취소 · 조치 완료 · 긴급 알림]");

async function addPhoto(fields) {
  const id = randomUUID();
  for (const p of Object.values(paths(s.TEST, id))) {
    const r = await upload(s.worker, p, jpg);
    expect(r.ok, `${p} — ${why(r)}`);
  }
  const r = await insertPhoto(s.worker, { id, site_id: s.TEST, space_id: s["T101-02"].id, ...paths(s.TEST, id), ...fields });
  expect(r.status === 201, why(r));
  return id;
}

await check("감리 분류 — 조합 이름은 맨 뒤 (W-08, D-35)", async () => {
  s.id3 = await addPhoto({ is_quality: true, is_supervision: true, action_state: "needed", note: "연결 테스트 — 품질 + 감리 (가상)" });
  const p = await readPhoto(s.id3);
  expect(p?.category_key === "품질,감리", `분류 조합이 ${p?.category_key}`);
  return "품질,감리";
});

await check("작성자가 자기 사진을 고침 — 보드판 새 파일, 시각 · 공간은 그대로 (P-10, D-36)", async () => {
  const before = await readPhoto(s.id3);
  const revision = randomUUID().replaceAll("-", "").slice(0, 8);
  const display = `display/${s.TEST}/${s.id3}-${revision}.jpg`;
  const thumb = `thumb/${s.TEST}/${s.id3}-${revision}.jpg`;
  for (const p of [display, thumb]) {
    const r = await upload(s.worker, p, jpg);
    expect(r.ok, `${p} — ${why(r)}`);
  }
  const r = await rpc("edit_photo", {
    p_photo_id: s.id3, p_is_construction: false, p_is_safety: true, p_is_quality: true, p_is_supervision: true,
    p_work_type: "방수", p_note: "연결 테스트 — 고침 (가상)", p_display_path: display, p_thumb_path: thumb,
  }, s.worker);
  expect(r.ok, why(r));
  const after = await readPhoto(s.id3);
  expect(after.category_key === "안전,품질,감리" && after.work_type === "방수" && after.edited_at, JSON.stringify(after));
  expect(after.taken_at === before.taken_at && after.space_id === before.space_id && after.original_path === before.original_path,
    "자동 값이 바뀌었습니다");
  const history = await rest(`photo_edits?select=action,editor_name,before,after&photo_id=eq.${s.id3}`, { as: s.worker });
  expect(history.ok && history.json.length === 1 && history.json[0].before.category === "품질,감리", why(history));
  return "이력 1건";
});

await check("다른 현장 사람은 고치지 못함", async () => {
  const r = await rpc("edit_photo", {
    p_photo_id: s.id3, p_is_construction: true, p_is_safety: false, p_is_quality: false, p_is_supervision: false,
    p_work_type: "방수", p_note: "", p_display_path: paths(s.TEST, s.id3).display_path, p_thumb_path: paths(s.TEST, s.id3).thumb_path,
  }, s.outsider);
  expect(!r.ok, "고쳐졌습니다!");
  return `HTTP ${r.status}`;
});

await check("조치 완료는 감리를 뺀 구성원 모두 (P-15, D-42)", async () => {
  const blocked = await rpc("set_photo_status", { p_photo_id: s.id3, p_status: "resolved" }, s.outsider);
  expect(!blocked.ok, "다른 현장 사람이 바꿨습니다!");
  const r = await rpc("set_photo_status", { p_photo_id: s.id3, p_status: "resolved" }, s.worker);
  expect(r.ok, why(r));
  const p = await readPhoto(s.id3);
  expect(p.status === "resolved" && p.resolved_by === s.worker.id, JSON.stringify(p));
  return "resolved";
});

await check("여러 장 한 번에 조치 완료 (P-15)", async () => {
  const id = await addPhoto({ is_safety: true, action_state: "needed", note: "연결 테스트 — 여러 장 조치 완료 (가상)" });
  const r = await rpc("set_photos_status", { p_photo_ids: [id, s.id3], p_status: "resolved" }, s.worker);
  expect(r.ok && r.json === 2, why(r));
  const p = await readPhoto(id);
  expect(p.status === "resolved", JSON.stringify(p));
  return "2장";
});

await check("조치 상태 — 기본은 일반, 긴급은 조치 필요, 조치 완료로 올리면 처리자가 올린 사람 (D-50)", async () => {
  const plain = await readPhoto(await addPhoto({ is_safety: true, note: "연결 테스트 — 일반 (가상)" }));
  expect(plain.action_state === "none" && plain.status === "open", JSON.stringify(plain));
  const urgent = await readPhoto(await addPhoto({ is_safety: true, is_urgent: true, note: "연결 테스트 — 긴급 상태 (가상)" }));
  expect(urgent.action_state === "needed", `긴급 사진의 상태가 ${urgent.action_state}`);
  const done = await readPhoto(await addPhoto({ is_safety: true, action_state: "done", note: "연결 테스트 — 조치 완료로 올림 (가상)" }));
  expect(done.action_state === "done" && done.status === "resolved" && done.resolved_by === s.worker.id, JSON.stringify(done));
  return "none · needed · done";
});

await check("조치 상태 바꾸기 — 일반 사진은 조치 완료 불가, 직접 바꾸기는 올린 사람 · 관리자 (D-50)", async () => {
  const id = await addPhoto({ is_safety: true, note: "연결 테스트 — 상태 바꾸기 (가상)" });
  const blocked = await rpc("set_photo_status", { p_photo_id: id, p_status: "resolved" }, s.worker);
  expect(!blocked.ok, "일반 사진이 조치 완료가 됐습니다!");
  const other = await rpc("set_photo_action_state", { p_photo_id: id, p_state: "needed" }, s.outsider);
  expect(!other.ok, "다른 현장 사람이 바꿨습니다!");
  const r = await rpc("set_photo_action_state", { p_photo_id: id, p_state: "needed" }, s.worker);
  expect(r.ok, why(r));
  const back = await rpc("set_photo_action_state", { p_photo_id: id, p_state: "none" }, s.worker);
  expect(back.ok, why(back));
  const urgentId = await addPhoto({ is_safety: true, is_urgent: true, note: "연결 테스트 — 긴급은 일반 불가 (가상)" });
  const noUrgent = await rpc("set_photo_action_state", { p_photo_id: urgentId, p_state: "none" }, s.worker);
  expect(!noUrgent.ok, "긴급 사진이 일반이 됐습니다!");
  return "일반 ↔ 조치 필요 ok, 긴급 일반 불가";
});

await check("조치 전 사진 잇기 — 조치 완료만, 같은 공간의 조치 필요 사진과만 (D-52)", async () => {
  const before = await addPhoto({ is_safety: true, action_state: "needed", note: "연결 테스트 — 조치 전 (가상)" });
  const after = await addPhoto({ is_safety: true, action_state: "done", resolves_photo_id: before, note: "연결 테스트 — 조치 후 (가상)" });
  const list = await rest(`photo_list?select=id,has_fix,resolves_photo_id&id=in.(${before},${after})`, { as: s.worker });
  const rows = Object.fromEntries((list.json ?? []).map((r) => [r.id, r]));
  expect(rows[before]?.has_fix === true && rows[after]?.resolves_photo_id === before, JSON.stringify(list.json));
  // 일반 사진과는 이을 수 없다
  const plain = await addPhoto({ is_safety: true, note: "연결 테스트 — 일반 (가상)" });
  const id = randomUUID();
  const bad = await insertPhoto(s.worker, { id, site_id: s.TEST, space_id: s["T101-02"].id, ...paths(s.TEST, id), is_safety: true, action_state: "done", resolves_photo_id: plain });
  expect(bad.status !== 201 && /조치 필요 사진/.test(why(bad)), `일반 사진과 이어졌습니다! ${why(bad)}`);
  return "이어짐 · has_fix · 일반 사진 거부";
});

await check("취소하면 목록에서 빠지고 기록은 남음 (P-11)", async () => {
  const id = await addPhoto({ is_construction: true, note: "연결 테스트 — 취소할 사진 (가상)" });
  const r = await rpc("cancel_photo", { p_photo_id: id, p_reason: "연결 테스트" }, s.worker);
  expect(r.ok, why(r));
  const list = await rest(`photo_list?select=id&id=eq.${id}`, { as: s.worker });
  expect(list.ok && list.json.length === 0, "목록에 남아 있습니다");
  const row = await readPhoto(id);
  expect(row?.canceled_at && row.cancel_reason === "연결 테스트", "기록이 없습니다");
  return "목록 0, 기록 있음";
});

await check("긴급 — 받는 사람은 서버가 정하고 한 번만 (S-11)", async () => {
  const id = await addPhoto({ is_safety: true, is_urgent: true, note: "연결 테스트 — 긴급 (가상)" });
  const first = await rpc("urgent_recipients", { p_photo_id: id }, s.worker);
  expect(first.ok, why(first));
  expect(first.json.some((r) => r.user_id === s.admin.id), "관리자가 받는 사람에 없습니다");
  expect(!first.json.some((r) => r.user_id === s.worker.id), "올린 본인이 들어 있습니다");
  const again = await rpc("urgent_recipients", { p_photo_id: id }, s.worker);
  expect(!again.ok, "두 번 보내졌습니다!");
  const done = await rpc("record_urgent_alert", { p_photo_id: id, p_people: first.json.length, p_delivered: 0, p_gone: [] }, s.worker);
  expect(done.ok, why(done));
  s.urgent = id;
  return `${first.json.length}명`;
});

await check("긴급 확인 — 누가 확인했는지 목록에 보임 (P-14)", async () => {
  const r = await rpc("ack_photo", { p_photo_id: s.urgent }, s.admin);
  expect(r.ok, why(r));
  const list = await rest(`photo_list?select=acked_by,is_urgent&id=eq.${s.urgent}`, { as: s.worker });
  expect(list.ok && list.json[0].is_urgent && list.json[0].acked_by.length === 1, why(list));
  return list.json[0].acked_by.join(", ");
});

await check("사진 기록 직접 수정은 그대로 막힘 (N-01)", async () => {
  const r = await rest(`photos?id=eq.${s.urgent}`, {
    method: "PATCH",
    headers: JSON_HEADERS,
    body: JSON.stringify({ taken_at: "2000-01-01T00:00:00Z" }),
    as: s.admin,
  });
  const p = await readPhoto(s.urgent);
  expect(!r.ok || p.taken_at !== "2000-01-01T00:00:00+00:00", "촬영 시각이 바뀌었습니다!");
  return `HTTP ${r.status}`;
});

// ---------- 요약 ----------
const passed = results.filter(Boolean).length;
console.log(`\n결과: ${passed} / ${results.length} 통과`);
if (passed === results.length) {
  console.log("서버 완료 기준 충족 — 구성원만 올리고 보며, 비구성원 · 다른 현장 · 분류 없음 · 수정 · 삭제는 막힙니다.");
}
console.log("\n테스트 사진 6장이 TEST 현장(테스트동 101호 욕실1)에 남았습니다(1장은 취소 상태). 시연 현장 SNOWDON에는 영향이 없습니다.");
console.log(`TEST 현장에 받지 않은 초대(${INVITEE}) 1개가 있습니다. 다시 실행해도 늘지 않습니다.`);
process.exitCode = passed === results.length ? 0 : 1;
