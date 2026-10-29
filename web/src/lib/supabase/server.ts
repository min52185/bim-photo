import "server-only";
import { cookies } from "next/headers";
import { createServerClient } from "@supabase/ssr";
import { assertSupabaseConfig, supabaseKey, supabaseUrl } from "./config";

/**
 * 서버 컴포넌트 · 서버 함수 · 라우트 핸들러용. 요청마다 새로 만든다 (여러 요청이 같이 쓰면 안 됨).
 * 요청한 사람의 로그인으로 Supabase를 부르므로 비밀키 없이 RLS가 그대로 적용된다 (D-26, D-28)
 */
export async function createClient() {
  assertSupabaseConfig();
  const cookieStore = await cookies();

  return createServerClient(supabaseUrl, supabaseKey, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          for (const { name, value, options } of cookiesToSet) cookieStore.set(name, value, options);
        } catch {
          // 서버 컴포넌트에서는 쿠키를 쓸 수 없다. 로그인 갱신은 src/proxy.ts 가 맡는다
        }
      },
    },
  });
}
