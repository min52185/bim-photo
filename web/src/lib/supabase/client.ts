import { createBrowserClient } from "@supabase/ssr";
import { assertSupabaseConfig, supabaseKey, supabaseUrl } from "./config";

/** 브라우저(클라이언트 컴포넌트)용. 로그인 상태는 쿠키에 있어 서버와 같이 쓴다 */
export function createClient() {
  assertSupabaseConfig();
  return createBrowserClient(supabaseUrl, supabaseKey);
}
