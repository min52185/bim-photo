// Autodesk Platform Services(APS) 공용 도구 — 3D 보기 미리 확인용 (결정 D-23)
// 비밀키(APS_CLIENT_SECRET)는 저장소 루트의 .env.local 에서만 읽고, 어디에도 출력하지 않는다

import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

export const here = dirname(fileURLToPath(import.meta.url));
export const repo = join(here, "..", "..");
export const BASE = "https://developer.api.autodesk.com";
const modelFile = join(here, "model.local.json");

function readEnvFile() {
  const p = join(repo, ".env.local");
  const env = {};
  if (!existsSync(p)) return env;
  let text = readFileSync(p, "utf8");
  if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
  for (const line of text.split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)$/);
    if (m) env[m[1]] = m[2].trim();
  }
  return env;
}
const fileEnv = readEnvFile();
export const envOf = (name) => process.env[name] || fileEnv[name] || "";

export function credentials() {
  const id = envOf("APS_CLIENT_ID");
  const secret = envOf("APS_CLIENT_SECRET");
  if (!id || !secret)
    throw new Error(".env.local 에 APS_CLIENT_ID · APS_CLIENT_SECRET 이 비어 있습니다. tools/aps/README.md 1번을 보세요");
  return { id, secret };
}

// 2-legged 토큰 (client credentials). scope 별로 만료 1분 전까지 다시 씀
const tokens = new Map();
export async function getToken(scope) {
  const hit = tokens.get(scope);
  if (hit && hit.until > Date.now() + 60_000) return hit;
  const { id, secret } = credentials();
  const res = await fetch(`${BASE}/authentication/v2/token`, {
    method: "POST",
    headers: {
      Authorization: "Basic " + Buffer.from(`${id}:${secret}`).toString("base64"),
      "Content-Type": "application/x-www-form-urlencoded",
      Accept: "application/json",
    },
    body: new URLSearchParams({ grant_type: "client_credentials", scope }),
  });
  if (!res.ok)
    throw new Error(`토큰 발급 실패 (HTTP ${res.status}). Client ID · Secret, 앱이 Developer Hub에 들어 있는지 확인하세요: ${(await res.text()).slice(0, 300)}`);
  const t = await res.json();
  const token = { access_token: t.access_token, until: Date.now() + t.expires_in * 1000 };
  tokens.set(scope, token);
  return token;
}

/** APS REST 호출. raw 이면 Response 를 그대로, 아니면 JSON 을 돌려주고 실패하면 오류 */
export async function api(method, path, { scope, body, headers = {}, raw = false } = {}) {
  const { access_token } = await getToken(scope);
  const res = await fetch(path.startsWith("http") ? path : BASE + path, {
    method,
    headers: {
      Authorization: `Bearer ${access_token}`,
      ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
      ...headers,
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  if (raw) return res;
  const text = await res.text();
  if (!res.ok) {
    const e = new Error(`${method} ${path.split("?")[0]} → HTTP ${res.status}: ${text.slice(0, 400)}`);
    e.status = res.status;
    throw e;
  }
  return text ? JSON.parse(text) : null;
}

/** OSS objectId → 뷰어 · 변환에 쓰는 URN (base64url, 패딩 없음) */
export const toUrn = (objectId) => Buffer.from(objectId).toString("base64url");

/** 마지막으로 올린 모델 (tools/aps/model.local.json, 저장소에 올리지 않음) */
export function readModel() {
  if (!existsSync(modelFile)) throw new Error("올린 모델이 없습니다. 먼저 upload-model.mjs 를 실행하세요");
  return JSON.parse(readFileSync(modelFile, "utf8"));
}
export function saveModel(model) {
  writeFileSync(modelFile, JSON.stringify(model, null, 2) + "\n");
}

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** manifest 를 받는다. 변환 요청 직후에는 404 일 수 있어 null */
export async function manifestOf(urn) {
  try {
    return await api("GET", `/modelderivative/v2/designdata/${urn}/manifest`, { scope: "data:read" });
  } catch (e) {
    if (e.status === 404) return null;
    throw e;
  }
}

/** manifest 안의 모든 노드 (derivatives · children) */
export function nodesOf(manifest) {
  const out = [];
  (function walk(n) {
    out.push(n);
    for (const c of n.derivatives || []) walk(c);
    for (const c of n.children || []) walk(c);
  })(manifest);
  return out;
}

/** CLI 진입점 — 오류를 한 줄로 보여주고 끝낸다 */
export function run(main) {
  main().catch((e) => {
    console.error(`\n오류: ${e.message || e}`);
    process.exit(1);
  });
}
