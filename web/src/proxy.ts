import { NextResponse, type NextRequest } from "next/server";
import { createServerClient } from "@supabase/ssr";
import { supabaseKey, supabaseUrl } from "@/lib/supabase/config";
import { safeNextPath } from "@/lib/next-path";

// 로그인해야 들어갈 수 있는 주소 (D-26). /invite 는 로그인 전에도 초대 내용을 보여줘야 해서 뺀다
const PROTECTED = ["/sites", "/field", "/admin", "/photos", "/view", "/q"];
// 로그인한 사람이 다시 볼 필요 없는 주소 — 내 현장으로 보낸다 (C-01)
const SIGNED_IN_SKIP = ["/", "/login", "/signup"];

const matches = (path: string, prefixes: string[]) =>
  prefixes.some((p) => path === p || path.startsWith(p + "/"));

/**
 * 모든 요청 앞에서 Supabase 로그인 쿠키를 갱신하고, 로그인 여부로만 빠르게 길을 나눈다.
 * 권한(어느 현장의 구성원인지)은 여기서 보지 않는다. 화면 · 서버 함수 · RLS가 다시 확인한다
 */
export async function proxy(request: NextRequest) {
  let response = NextResponse.next({ request });

  const supabase = createServerClient(supabaseUrl, supabaseKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet, headers) {
        for (const { name, value } of cookiesToSet) request.cookies.set(name, value);
        response = NextResponse.next({ request });
        for (const { name, value, options } of cookiesToSet) response.cookies.set(name, value, options);
        for (const [key, value] of Object.entries(headers)) response.headers.set(key, value);
      },
    },
  });

  const { data } = await supabase.auth.getClaims();
  const signedIn = Boolean(data?.claims);
  const { pathname, search } = request.nextUrl;

  if (!signedIn && matches(pathname, PROTECTED)) {
    const url = new URL("/login", request.url);
    url.searchParams.set("next", pathname + search);
    return redirectKeepingCookies(url, response);
  }
  if (signedIn && SIGNED_IN_SKIP.includes(pathname)) {
    const next = safeNextPath(request.nextUrl.searchParams.get("next"));
    return redirectKeepingCookies(new URL(next, request.url), response);
  }
  return response;
}

// 방금 갱신한 로그인 쿠키를 옮겨 실어야 다음 화면에서 로그인이 풀리지 않는다
function redirectKeepingCookies(url: URL, from: NextResponse) {
  const redirect = NextResponse.redirect(url);
  for (const cookie of from.cookies.getAll()) redirect.cookies.set(cookie);
  for (const key of ["cache-control", "expires", "pragma"]) {
    const value = from.headers.get(key);
    if (value) redirect.headers.set(key, value);
  }
  return redirect;
}

export const config = {
  // 정적 파일 · 이미지는 건너뜀
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)"],
};
