/**
 * 로그인 뒤 돌아갈 주소(?next=). 우리 사이트 안의 경로만 받는다.
 * "//다른사이트" 나 "/\다른사이트" 처럼 밖으로 나가는 주소는 기본값으로 바꾼다
 */
export function safeNextPath(next: string | null | undefined, fallback = "/sites") {
  if (!next || !next.startsWith("/") || next.startsWith("//") || next.startsWith("/\\")) return fallback;
  return next;
}
