import { NextResponse } from "next/server";
import { aiConfigured, suggestFromPhoto } from "@/lib/photo-ai";
import { createClient } from "@/lib/supabase/server";
import { loadWorkRows } from "@/lib/work-types";

// 사진을 보고 공종 추천 · 설명 (W-21, 결정 D-51). 올리기 전에 부르는 제안 기능이라 사진은 저장하지 않는다.
// 로그인한 그 현장 구성원만 쓴다 — 공종 목록을 요청한 사람의 로그인으로 읽어 RLS가 구성원을 가려 준다
const MAX_BYTES = 1_500_000; // 브라우저가 긴 변 1024px 로 줄여 보낸다. 그보다 큰 것은 막는다

export async function POST(request: Request) {
  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  if (!claims?.claims) return NextResponse.json({ error: "로그인이 필요합니다" }, { status: 401 });
  if (!aiConfigured()) return NextResponse.json({ error: "AI 추천이 아직 켜지지 않았습니다" }, { status: 503 });

  const form = await request.formData().catch(() => null);
  const siteId = form?.get("site");
  const image = form?.get("image");
  const place = String(form?.get("place") ?? "").slice(0, 100);
  if (typeof siteId !== "string" || !(image instanceof Blob)) {
    return NextResponse.json({ error: "현장과 사진이 필요합니다" }, { status: 400 });
  }
  if (image.size === 0 || image.size > MAX_BYTES) {
    return NextResponse.json({ error: "사진이 너무 큽니다" }, { status: 413 });
  }

  const rows = await loadWorkRows(supabase, siteId);
  if (rows.length === 0) return NextResponse.json({ error: "이 현장의 공종 목록이 없습니다" }, { status: 404 });

  try {
    const suggestion = await suggestFromPhoto(new Uint8Array(await image.arrayBuffer()), rows, place);
    return NextResponse.json(suggestion, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 502 });
  }
}
