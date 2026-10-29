// upload-model.mjs --register 가 쓰는 Supabase 호출 (models 표, 데이터 형식 2 · 15장)
// 관리자 본인의 로그인으로 부른다 — 비밀키(service_role)를 쓰지 않고 RLS · 하루 한도가 그대로 적용된다 (D-28)
// 비밀번호 · 토큰은 출력하지 않는다

import { envOf } from "./aps.mjs";

const base = () => envOf("SUPABASE_URL").replace(/\/+$/, "").replace(/\/rest\/v1$/, "");
const key = () => envOf("SUPABASE_ANON_KEY");

/** 현장 관리자로 로그인. ADMIN_EMAIL · ADMIN_PASSWORD, 없으면 연결 테스트용 TEST_ADMIN_* */
export async function signInAdmin() {
  const email = envOf("ADMIN_EMAIL") || envOf("TEST_ADMIN_EMAIL");
  const password = envOf("ADMIN_PASSWORD") || envOf("TEST_ADMIN_PASSWORD");
  if (!base() || !key() || !email || !password)
    throw new Error(".env.local 에 SUPABASE_URL · SUPABASE_ANON_KEY 와 관리자 계정(ADMIN_* 또는 TEST_ADMIN_*)이 있어야 합니다");
  const res = await fetch(`${base()}/auth/v1/token?grant_type=password`, {
    method: "POST",
    headers: { apikey: key(), "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  if (!res.ok) throw new Error(`${email} 로그인 실패 (HTTP ${res.status})`);
  const s = await res.json();
  return { email, token: s.access_token };
}

async function rest(session, method, path, body) {
  const res = await fetch(`${base()}/rest/v1/${path}`, {
    method,
    headers: {
      apikey: key(),
      Authorization: `Bearer ${session.token}`,
      "Content-Type": "application/json",
      Prefer: "return=representation",
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  const json = text ? JSON.parse(text) : null;
  if (!res.ok) throw new Error(json?.message ?? `HTTP ${res.status}`);
  return json;
}

/** 내가 구성원인 현장 (보기는 구성원만, D-26) */
export async function siteByCode(session, code) {
  const rows = await rest(session, "GET", `sites?select=id,code,name&code=eq.${encodeURIComponent(code)}`);
  if (!rows.length) throw new Error(`${code} 현장이 없거나 ${session.email}이(가) 그 현장 구성원이 아닙니다`);
  return rows[0];
}

/** models 한 줄 추가 (uploading). 관리자만 · 현장당 하루 3번 (003_service.sql) */
export async function insertModel(session, row) {
  const [m] = await rest(session, "POST", "models", row);
  return m;
}

/** 상태 갱신 — aps_urn · status · progress · error · active 만 바꿀 수 있다 */
export async function updateModel(session, id, patch) {
  await rest(session, "PATCH", `models?id=eq.${id}`, patch);
}
