import { NextResponse } from "next/server";
import { viewerToken } from "@/lib/aps";
import { createClient } from "@/lib/supabase/server";

// 3D 보기용 Autodesk 보기 전용 토큰 (V-06). 로그인한 사람에게만 준다 (D-26)
export async function GET() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  if (!data?.claims) return NextResponse.json({ error: "로그인이 필요합니다" }, { status: 401 });

  try {
    return NextResponse.json(await viewerToken(), { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}
