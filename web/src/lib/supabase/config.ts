// Supabase 주소와 공개 키. next.config.ts 가 저장소 맨 위 .env.local 의 SUPABASE_URL · SUPABASE_ANON_KEY 를 넣어 준다
export const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
export const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "";

export function assertSupabaseConfig() {
  if (!supabaseUrl || !supabaseKey) {
    throw new Error(
      "Supabase 설정이 비어 있습니다. 저장소 맨 위 .env.local 에 SUPABASE_URL · SUPABASE_ANON_KEY 를 넣고 다시 실행하세요",
    );
  }
}
