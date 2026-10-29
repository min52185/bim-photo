/** Supabase(PostgREST) 오류를 화면용으로. 무료 등급 한도는 hint = plan_limit (데이터 형식 16장) */
export function describeError(error: { message: string; hint?: string | null } | null) {
  if (!error) return null;
  return { message: error.message, planLimit: error.hint === "plan_limit" };
}
