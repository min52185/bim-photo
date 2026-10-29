/**
 * 초대 링크 · QR에 넣을 사이트 주소. 배포 뒤에는 환경 변수 SITE_URL (예: https://bim-photo.vercel.app),
 * 없으면 지금 요청이 들어온 주소. localhost 주소는 폰에서 열리지 않으므로 화면에서 따로 알린다
 */
export function siteOrigin(h: Headers) {
  const fromEnv = process.env.SITE_URL?.replace(/\/+$/, "");
  if (fromEnv) return fromEnv;
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3100";
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  return `${proto}://${host}`;
}

export const isLocalOrigin = (origin: string) => /\/\/(localhost|127\.0\.0\.1)(:|$)/.test(origin);
