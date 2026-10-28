// Supabase 4단계 연결 테스트
// 실행: node supabase/test/smoke-test.mjs
// 먼저 SQL Editor에서 migrations/001_init.sql → seed/rooms.sql 을 실행해 두어야 합니다.
//
// 확인하는 것
//   되어야 하는 것: 방 목록 · 사진 3종 업로드 · 기록 추가 · 애드인 방식 조회 · 공개 썸네일
//   막혀야 하는 것: 기록 수정 · 삭제, 경로 규칙 위반, '조치 완료'로 추가, 없는 방, 허용 폴더 밖 업로드,
//                   사진 덮어쓰기 · 삭제
//
// 주의: 101호에 테스트 사진 1장이 남습니다. 공개 키로는 지울 수 없게 설계했기 때문입니다.
//       시연 전에 supabase/README.md 의 "테스트 데이터 지우기"를 따라 지우세요.

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { randomUUID } from "node:crypto";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "..", "..");
const ROOM = "101";
const BUCKET = "photos";
const TEST_UPLOADER = "연결 테스트";

// ---------- 설정 읽기 ----------
function loadEnv() {
  let text;
  try {
    text = readFileSync(join(root, ".env.local"), "utf8");
  } catch {
    console.error("❌ .env.local 이 없습니다. .env.example 을 복사해 값을 채우세요");
    process.exit(1);
  }
  const env = {};
  for (const line of text.replace(/^\uFEFF/, "").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z_]+)\s*=\s*(.*?)\s*$/);
    if (m) env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
  return env;
}

function decodeJwt(k) {
  try {
    return Buffer.from(k.split(".")[1], "base64url").toString("utf8");
  } catch {
    return "";
  }
}

const env = loadEnv();
const BASE = (env.SUPABASE_URL || "").replace(/\/+$/, "").replace(/\/rest\/v1$/, "");
const KEY = env.SUPABASE_ANON_KEY || "";
if (!BASE || !KEY) {
  console.error("❌ .env.local 에 SUPABASE_URL 과 SUPABASE_ANON_KEY 를 모두 채우세요");
  process.exit(1);
}
if (KEY.startsWith("sb_secret_") || /"role"\s*:\s*"service_role"/.test(decodeJwt(KEY))) {
  console.error("❌ 관리자 키(secret / service_role)가 들어 있습니다. 공개용 키로 바꾸세요");
  process.exit(1);
}
// 예전 형식(JWT) 키는 Authorization 헤더도 함께 보냄
const AUTH = KEY.startsWith("eyJ") ? { apikey: KEY, Authorization: `Bearer ${KEY}` } : { apikey: KEY };

// ---------- 요청 도우미 ----------
async function req(path, { method = "GET", headers = {}, body, auth = true } = {}) {
  const res = await fetch(BASE + path, { method, headers: { ...(auth ? AUTH : {}), ...headers }, body });
  const buf = Buffer.from(await res.arrayBuffer());
  const text = buf.toString("utf8");
  let json;
  try {
    json = JSON.parse(text);
  } catch {}
  return { status: res.status, ok: res.ok, headers: res.headers, buf, text, json };
}

const why = (r) => `HTTP ${r.status} ${String(r.json?.message ?? r.json?.error ?? r.text ?? "").slice(0, 140)}`;
const jsonHeaders = { "Content-Type": "application/json" };

const paths = (id, room = ROOM) => ({
  original_path: `original/${room}/${id}.jpg`,
  display_path: `display/${room}/${id}.jpg`,
  thumb_path: `thumb/${room}/${id}.jpg`,
});

const uploadObject = (path, bytes, extra = {}) =>
  req(`/storage/v1/object/${BUCKET}/${path}`, {
    method: "POST",
    headers: { "Content-Type": "image/jpeg", ...extra },
    body: bytes,
  });

const publicObject = (path) => req(`/storage/v1/object/public/${BUCKET}/${path}`, { auth: false });

const getPhoto = async (id) => (await req(`/rest/v1/photos?id=eq.${id}&select=id,status`)).json?.[0];

const insertPhoto = (row) =>
  req("/rest/v1/photos", {
    method: "POST",
    headers: { ...jsonHeaders, Prefer: "return=minimal" },
    body: JSON.stringify({ taken_at: new Date().toISOString(), ...row }),
  });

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

// ---------- 테스트 ----------
const jpg = readFileSync(join(here, "test-photo.jpg"));
const id = randomUUID();
const seedSql = readFileSync(join(root, "supabase", "seed", "rooms.sql"), "utf8");
const expectedRooms = (seedSql.match(/^\s+\('/gm) || []).length;

console.log(`\nSupabase: ${BASE.replace(/https:\/\/(\w{4})\w*/, "https://$1****")}`);
console.log(`테스트 사진 id: ${id}\n`);

console.log("[되어야 하는 것]");

await check(`방 목록 ${expectedRooms}개`, async () => {
  const r = await req("/rest/v1/rooms?select=room_number&limit=1", { headers: { Prefer: "count=exact" } });
  expect(r.ok, `${why(r)} — 001_init.sql 과 rooms.sql 을 실행했는지 확인하세요`);
  const total = Number((r.headers.get("content-range") || "").split("/")[1]);
  expect(total === expectedRooms, `${total}개 들어 있음 — rooms.sql 을 실행했는지 확인하세요`);
  return `${total}개`;
});

await check(`시연 방 ${ROOM} 조회`, async () => {
  const r = await req(`/rest/v1/rooms?room_number=eq.${ROOM}&select=room_number,name,level`);
  expect(r.ok && r.json?.length === 1, why(r));
  return `${r.json[0].name}, ${r.json[0].level}`;
});

for (const [kind, path] of Object.entries(paths(id))) {
  await check(`사진 업로드 — ${kind.replace("_path", "")}`, async () => {
    const r = await uploadObject(path, jpg);
    expect(r.ok, why(r));
    return path;
  });
}

await check("사진 기록 추가", async () => {
  const r = await insertPhoto({
    id,
    room_number: ROOM,
    uploader: TEST_UPLOADER,
    project_name: "BIM 현장사진 연동",
    work_type: "테스트",
    note: "4단계 연결 테스트 — 시연 전 삭제",
    ...paths(id),
  });
  expect(r.status === 201, why(r));
});

await check("애드인 방식 조회 (방 번호 → 최신순)", async () => {
  const r = await req(
    `/rest/v1/photos?room_number=eq.${ROOM}&order=taken_at.desc` +
      "&select=id,taken_at,uploader,work_type,note,status,thumb_path,display_path"
  );
  expect(r.ok, why(r));
  const row = r.json.find((x) => x.id === id);
  expect(row, "방금 넣은 사진이 조회되지 않습니다");
  expect(row.status === "open", `status 가 ${row.status}`);
  return `${ROOM}호 사진 ${r.json.length}장`;
});

await check("공개 썸네일 주소 (키 없이 열기)", async () => {
  const r = await publicObject(paths(id).thumb_path);
  expect(r.ok, why(r));
  expect(r.buf.length === jpg.length, `크기가 다름 ${r.buf.length} ≠ ${jpg.length}`);
  return `${r.headers.get("content-type")}, ${r.buf.length} bytes`;
});

console.log("\n[막혀야 하는 것]");

await check("기록 수정 차단", async () => {
  const r = await req(`/rest/v1/photos?id=eq.${id}`, {
    method: "PATCH",
    headers: { ...jsonHeaders, Prefer: "return=representation" },
    body: JSON.stringify({ status: "resolved" }),
  });
  const row = await getPhoto(id);
  expect(row?.status === "open", `수정됐습니다! (${why(r)})`);
  return `HTTP ${r.status}`;
});

await check("기록 삭제 차단", async () => {
  const r = await req(`/rest/v1/photos?id=eq.${id}`, {
    method: "DELETE",
    headers: { Prefer: "return=representation" },
  });
  expect(await getPhoto(id), `삭제됐습니다! (${why(r)})`);
  return `HTTP ${r.status}`;
});

await check("저장 경로 규칙 위반 차단", async () => {
  const bad = randomUUID();
  const r = await insertPhoto({ id: bad, room_number: ROOM, ...paths(bad), original_path: `original/${ROOM}/wrong.jpg` });
  expect(!r.ok, "규칙에 안 맞는 경로가 저장됐습니다");
  return `HTTP ${r.status} ${r.json?.code ?? ""}`.trim();
});

await check("'조치 완료' 상태로 추가 차단", async () => {
  const bad = randomUUID();
  const r = await insertPhoto({ id: bad, room_number: ROOM, status: "resolved", ...paths(bad) });
  expect(!r.ok, "resolved 상태로 저장됐습니다");
  return `HTTP ${r.status} ${r.json?.code ?? ""}`.trim();
});

await check("없는 방 번호 차단", async () => {
  const bad = randomUUID();
  const r = await insertPhoto({ id: bad, room_number: "NO_SUCH_ROOM", ...paths(bad, "NO_SUCH_ROOM") });
  expect(!r.ok, "없는 방에 저장됐습니다");
  return `HTTP ${r.status} ${r.json?.code ?? ""}`.trim();
});

await check("허용 폴더 밖 업로드 차단", async () => {
  const r = await uploadObject(`etc/${ROOM}/${randomUUID()}.jpg`, jpg);
  expect(!r.ok, "허용 폴더 밖에 올라갔습니다");
  return `HTTP ${r.status}`;
});

await check("사진 덮어쓰기 차단 (증빙 보존)", async () => {
  const r = await uploadObject(paths(id).original_path, Buffer.from("overwrite"), { "x-upsert": "true" });
  const now = await publicObject(paths(id).original_path);
  expect(now.buf.equals(jpg), `원본이 바뀌었습니다! (${why(r)})`);
  return `HTTP ${r.status}`;
});

await check("사진 파일 삭제 차단", async () => {
  const r = await req(`/storage/v1/object/${BUCKET}/${paths(id).original_path}`, { method: "DELETE" });
  const now = await publicObject(paths(id).original_path);
  expect(now.ok, `원본이 지워졌습니다! (${why(r)})`);
  return `HTTP ${r.status}`;
});

// ---------- 요약 ----------
const passed = results.filter(Boolean).length;
console.log(`\n결과: ${passed} / ${results.length} 통과`);
if (passed === results.length) {
  console.log("4단계 완료 기준 충족 — 방 목록이 들어 있고, 사진을 올리고 읽을 수 있으며, 막아야 할 동작은 막힙니다.");
}
console.log(`\n테스트 사진이 ${ROOM}호에 남았습니다 (uploader = '${TEST_UPLOADER}'). 시연 전에 supabase/README.md 를 보고 지우세요.`);
process.exitCode = passed === results.length ? 0 : 1;
