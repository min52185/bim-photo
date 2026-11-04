// 실시간 알림 확인 (007_realtime.sql, 결정 D-45)
// 실행: node supabase/test/realtime-test.mjs   — 먼저 SQL Editor 에서 migrations/007_realtime.sql 실행
//
// TEST 현장 사진 한 장의 상태를 작성자로 바꿨다가 원래대로 되돌린다 (사진 수는 늘지 않음).
// 관리자는 알림을 받아야 하고, 다른 현장 사람은 하나도 받지 않아야 한다 (RLS, D-26).
// 웹의 supabase-js 를 그대로 쓰므로 web 에서 npm install 을 한 뒤 실행한다. Node 22 이상 (WebSocket 내장)

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "..", "..");
const { createClient } = await import(pathToFileURL(join(root, "web/node_modules/@supabase/supabase-js/dist/index.mjs")).href);

// smoke-test.mjs 와 같은 .env.local 읽기
function loadEnv() {
  let text = readFileSync(join(root, ".env.local"), "utf8");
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

let pass = 0, fail = 0;
const check = (label, ok, detail = "") => {
  ok ? pass++ : fail++;
  console.log(`  ${ok ? "✅" : "❌"} ${label}${detail ? `  (${detail})` : ""}`);
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function signIn(name) {
  const client = createClient(BASE, KEY, { auth: { persistSession: false, autoRefreshToken: false } });
  const { error } = await client.auth.signInWithPassword(ACCOUNTS[name]);
  if (error) throw new Error(`${ACCOUNTS[name].email} 로그인 실패 — ${error.message}`);
  return client;
}

/** 화면(LiveRefresh)과 같은 방식으로 듣는다. 받은 알림을 모은다 */
async function listen(client, siteId) {
  const events = [];
  await client.realtime.setAuth();
  const channel = client.channel(`photos:${siteId}:${Math.random()}`);
  const status = await new Promise((resolve) => {
    channel
      .on("postgres_changes", { event: "*", schema: "public", table: "photos", filter: `site_id=eq.${siteId}` }, (c) => events.push(c))
      .subscribe((s) => (s === "SUBSCRIBED" || s === "CHANNEL_ERROR" || s === "TIMED_OUT") && resolve(s));
    setTimeout(() => resolve("TIMEOUT"), 15000);
  });
  return { events, status, channel };
}

const [admin, worker, outsider] = await Promise.all(["admin", "worker", "outsider"].map(signIn));

const { data: site } = await admin.from("sites").select("id").eq("code", "TEST").single();
if (!site) throw new Error("TEST 현장을 찾지 못했습니다");
const { data: photo } = await admin.from("photo_list").select("id, status").eq("site_code", "TEST").limit(1).single();
if (!photo) throw new Error("TEST 현장에 사진이 없습니다. smoke-test.mjs 를 먼저 실행하세요");

console.log("[실시간 알림]");
const [a, o] = await Promise.all([listen(admin, site.id), listen(outsider, site.id)]);
check("관리자 연결", a.status === "SUBSCRIBED", a.status);
check("다른 현장 사람 연결 (연결은 되지만 알림은 오지 않아야 함)", o.status === "SUBSCRIBED", o.status);

const other = photo.status === "open" ? "resolved" : "open";
const flip = async (s) => {
  const { error } = await worker.rpc("set_photo_status", { p_photo_id: photo.id, p_status: s });
  if (error) throw new Error(`상태 바꾸기 실패 — ${error.message}`);
};
const started = Date.now();
await flip(other);
for (let i = 0; i < 50 && a.events.length === 0; i++) await sleep(100);
const firstMs = Date.now() - started;
await flip(photo.status);   // 원래대로
await sleep(4000);

check("관리자가 상태 변경 알림을 받음", a.events.length >= 1, `${a.events.length}건, 첫 알림 ${firstMs}ms`);
check("알림이 그 사진의 변경", a.events.some((e) => e.eventType === "UPDATE" && e.new?.id === photo.id));
check("되돌린 것도 받음 (두 번째 알림)", a.events.length >= 2, `${a.events.length}건`);
check("다른 현장 사람은 하나도 받지 않음 (RLS)", o.events.length === 0, `${o.events.length}건`);

const { data: after } = await admin.from("photo_list").select("status").eq("id", photo.id).single();
check("사진 상태가 원래대로", after?.status === photo.status, after?.status);

await Promise.all([admin.removeAllChannels(), outsider.removeAllChannels()]);
console.log(`\n${pass}개 통과, ${fail}개 실패`);
process.exit(fail ? 1 : 0);
