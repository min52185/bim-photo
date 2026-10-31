import "server-only";

// Autodesk(APS) 서버 쪽 호출. 비밀키는 이 서버 코드에서만 읽는다 (D-23, D-28)
// - 보기 전용 토큰 (V-06, 데이터 형식 13장): 앱 전체에 쓰이지만, 모델을 가리키는 aps_urn 은 그 현장 구성원만 읽을 수 있다 (D-26)
// - 모델 올리기 · 변환 (V-07, 데이터 형식 15장): 쓰기 권한 토큰은 서버 밖으로 내보내지 않는다.
//   브라우저는 그 파일 조각에만 쓸 수 있는 서명 주소(60분)만 받는다

const BASE = "https://developer.api.autodesk.com";
const VIEW_SCOPE = "viewables:read";
const MODEL_SCOPE = "bucket:create bucket:read data:read data:write data:create";

/** 브라우저가 한 번에 올리는 조각 크기. S3 조각은 5MB 이상이어야 한다 (tools/aps/upload-model.mjs 와 같음) */
export const PART_SIZE = 10 * 1024 * 1024;

const tokens = new Map<string, { access_token: string; until: number }>();

async function token(scope: string) {
  const now = Date.now();
  const hit = tokens.get(scope);
  if (hit && hit.until > now + 60_000) return hit;
  const id = process.env.APS_CLIENT_ID;
  const secret = process.env.APS_CLIENT_SECRET;
  if (!id || !secret) throw new Error("APS_CLIENT_ID · APS_CLIENT_SECRET 이 없습니다 (저장소 맨 위 .env.local 또는 Vercel 환경 변수)");

  const res = await fetch(`${BASE}/authentication/v2/token`, {
    method: "POST",
    headers: {
      Authorization: "Basic " + Buffer.from(`${id}:${secret}`).toString("base64"),
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: new URLSearchParams({ grant_type: "client_credentials", scope }),
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`Autodesk 토큰 발급 실패 (HTTP ${res.status})`);
  const t = (await res.json()) as { access_token: string; expires_in: number };
  const fresh = { access_token: t.access_token, until: now + t.expires_in * 1000 };
  tokens.set(scope, fresh);
  return fresh;
}

export async function viewerToken() {
  const t = await token(VIEW_SCOPE);
  return { access_token: t.access_token, expires_in: Math.floor((t.until - Date.now()) / 1000) };
}

class ApsError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

async function aps<T>(method: string, path: string, { body, headers }: { body?: unknown; headers?: Record<string, string> } = {}) {
  const { access_token } = await token(MODEL_SCOPE);
  const res = await fetch(BASE + path, {
    method,
    headers: {
      Authorization: `Bearer ${access_token}`,
      ...(body !== undefined && { "Content-Type": "application/json" }),
      ...headers,
    },
    body: body === undefined ? undefined : JSON.stringify(body),
    cache: "no-store",
  });
  const text = await res.text();
  if (!res.ok) throw new ApsError(`Autodesk ${method} ${path.split("?")[0]} 실패 (HTTP ${res.status}) ${text.slice(0, 200)}`, res.status);
  return (text ? JSON.parse(text) : null) as T;
}

/** 앱마다 버킷 하나. 이름은 전 세계에서 겹치면 안 되어 Client ID 를 붙인다 (스크립트와 같은 버킷) */
const bucketKey = () => `bimphoto-${(process.env.APS_CLIENT_ID ?? "").toLowerCase()}`.slice(0, 128);
const uploadPath = (objectKey: string) =>
  `/oss/v2/buckets/${bucketKey()}/objects/${encodeURIComponent(objectKey)}/signeds3upload`;

async function ensureBucket() {
  try {
    await aps("POST", "/oss/v2/buckets", {
      body: { bucketKey: bucketKey(), policyKey: "persistent" },
      headers: { "x-ads-region": "US" },
    });
  } catch (e) {
    if (!(e instanceof ApsError && e.status === 409)) throw e; // 409 = 이미 있음
  }
}

/** 조각마다 PUT 할 서명 주소 (60분). 한 번에 25개까지라 나눠 받는다 */
export async function signedUploadUrls(objectKey: string, size: number) {
  await ensureBucket();
  const parts = Math.max(1, Math.ceil(size / PART_SIZE));
  let uploadKey: string | undefined;
  const urls: string[] = [];
  for (let first = 1; first <= parts; first += 25) {
    const q = new URLSearchParams({
      parts: String(Math.min(25, parts - first + 1)),
      firstPart: String(first),
      minutesExpiration: "60",
    });
    if (uploadKey) q.set("uploadKey", uploadKey);
    const r = await aps<{ uploadKey: string; urls: string[] }>("GET", `${uploadPath(objectKey)}?${q}`);
    uploadKey = r.uploadKey;
    urls.push(...r.urls);
  }
  return { uploadKey: uploadKey!, urls, partSize: PART_SIZE };
}

/** 조각을 다 올린 뒤 하나의 파일로 합치고, 뷰어 · 변환에 쓰는 URN 을 돌려준다 */
export async function completeUpload(objectKey: string, uploadKey: string) {
  const done = await aps<{ objectId: string; size: number }>("POST", uploadPath(objectKey), { body: { uploadKey } });
  return { urn: Buffer.from(done.objectId).toString("base64url"), size: done.size };
}

/** 변환 요청 — SVF2, Room 이 3D 에 들어가도록 master view 를 만든다 (데이터 형식 13장) */
export async function startTranslation(urn: string) {
  await aps("POST", "/modelderivative/v2/designdata/job", {
    headers: { "x-ads-force": "true" },
    body: {
      input: { urn },
      output: { formats: [{ type: "svf2", views: ["2d", "3d"], advanced: { generateMasterViews: true } }] },
    },
  });
}

type ManifestNode = {
  status?: string;
  progress?: string;
  messages?: { type: string; code: string; message: string }[];
  derivatives?: ManifestNode[];
  children?: ManifestNode[];
};

/** 변환 상태. 요청 직후에는 manifest 가 아직 없어(404) pending 으로 본다 */
export async function translationStatus(urn: string) {
  let m: ManifestNode;
  try {
    m = await aps<ManifestNode>("GET", `/modelderivative/v2/designdata/${urn}/manifest`);
  } catch (e) {
    if (e instanceof ApsError && e.status === 404) return { status: "pending", progress: 0, message: "" };
    throw e;
  }
  const status = m.status ?? "pending"; // pending · inprogress · success · failed · timeout
  const percent = Number.parseInt(m.progress ?? "", 10);
  const messages: string[] = [];
  (function walk(n: ManifestNode) {
    for (const msg of n.messages ?? []) if (msg.type === "error") messages.push(`${msg.code}: ${msg.message}`);
    for (const c of [...(n.derivatives ?? []), ...(n.children ?? [])]) walk(c);
  })(m);
  return {
    status,
    progress: status === "success" ? 100 : Number.isFinite(percent) ? percent : 0,
    message: messages[0] ?? "",
  };
}
