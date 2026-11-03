import { redirect } from "next/navigation";
import type { NextRequest } from "next/server";
import { safeNextPath } from "@/lib/next-path";
import { createClient } from "@/lib/supabase/server";

// 비밀번호 재설정 메일의 링크가 돌아오는 곳 (C-05, 결정 D-40). 받은 값을 로그인으로 바꾸고 다음 화면으로 보낸다.
// 요청한 브라우저에 남긴 값이 있어야 바뀌므로, 다른 브라우저에서 열면 실패한다
export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;
  const code = searchParams.get("code");

  const supabase = await createClient();
  const failed = !code || (await supabase.auth.exchangeCodeForSession(code)).error;
  redirect(failed ? "/forgot-password?expired=1" : safeNextPath(searchParams.get("next")));
}
