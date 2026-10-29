import "server-only";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

export type CurrentUser = {
  id: string;
  email: string;
  name: string; // profiles.display_name — 보드판 "작성자"
};

/** 로그인한 사람. 없으면 null (화면 위쪽 메뉴처럼 로그인 여부만 볼 때) */
export async function getCurrentUser(): Promise<CurrentUser | null> {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const claims = data?.claims;
  if (!claims?.sub) return null;

  const { data: profile } = await supabase
    .from("profiles")
    .select("display_name")
    .eq("user_id", claims.sub)
    .maybeSingle();

  const email = typeof claims.email === "string" ? claims.email : "";
  return { id: claims.sub, email, name: profile?.display_name ?? email.split("@")[0] };
}

/**
 * 로그인이 꼭 필요한 화면용. 없으면 로그인 화면으로 보내고, 로그인 뒤 nextPath로 돌아온다.
 * src/proxy.ts 가 먼저 막지만, 화면에서도 다시 확인한다 (Next.js 문서: 데이터 가까이에서 확인)
 */
export async function requireUser(nextPath: string): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!user) redirect(`/login?next=${encodeURIComponent(nextPath)}`);
  return user;
}
