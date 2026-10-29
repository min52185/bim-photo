import "server-only";

// Autodesk(APS) 보기 전용 토큰 (V-06, 데이터 형식 13장). 비밀키는 이 서버 코드에서만 읽는다
// 토큰은 앱 전체에 쓰이지만, 모델을 가리키는 aps_urn 은 그 현장 구성원만 읽을 수 있다 (D-26)

let cached: { access_token: string; until: number } | null = null;

export async function viewerToken() {
  const now = Date.now();
  if (cached && cached.until > now + 60_000) {
    return { access_token: cached.access_token, expires_in: Math.floor((cached.until - now) / 1000) };
  }
  const id = process.env.APS_CLIENT_ID;
  const secret = process.env.APS_CLIENT_SECRET;
  if (!id || !secret) throw new Error("APS_CLIENT_ID · APS_CLIENT_SECRET 이 없습니다 (저장소 맨 위 .env.local 또는 Vercel 환경 변수)");

  const res = await fetch("https://developer.api.autodesk.com/authentication/v2/token", {
    method: "POST",
    headers: {
      Authorization: "Basic " + Buffer.from(`${id}:${secret}`).toString("base64"),
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: new URLSearchParams({ grant_type: "client_credentials", scope: "viewables:read" }),
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`Autodesk 토큰 발급 실패 (HTTP ${res.status})`);
  const t = (await res.json()) as { access_token: string; expires_in: number };
  cached = { access_token: t.access_token, until: now + t.expires_in * 1000 };
  return { access_token: t.access_token, expires_in: t.expires_in };
}
