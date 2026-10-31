import { NextResponse } from "next/server";
import { completeUpload, startTranslation } from "@/lib/aps";
import { createClient } from "@/lib/supabase/server";

// 올리기 완료 → 변환 요청 (V-07, 데이터 형식 15장 4번)
export async function POST(request: Request, ctx: RouteContext<"/api/models/[id]/complete">) {
  const { id } = await ctx.params;
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getClaims();
  if (!auth?.claims) return NextResponse.json({ error: "로그인이 필요합니다" }, { status: 401 });

  const body = (await request.json().catch(() => null)) as { uploadKey?: unknown } | null;
  const uploadKey = typeof body?.uploadKey === "string" ? body.uploadKey : "";
  if (!uploadKey) return NextResponse.json({ error: "uploadKey 가 없습니다" }, { status: 400 });

  // 올리는 중인 모델을 관리자만 고칠 수 있다 (RLS models_update_admin). 고쳐진 줄이 없으면 관리자가 아니거나 이미 끝난 모델
  const { data: model } = await supabase
    .from("models")
    .update({ error: null })
    .eq("id", id)
    .eq("status", "uploading")
    .select("id, object_key")
    .maybeSingle();
  if (!model) return NextResponse.json({ error: "올리는 중인 모델이 아니거나, 이 현장의 관리자가 아닙니다" }, { status: 409 });

  try {
    const { urn } = await completeUpload(model.object_key, uploadKey);
    await startTranslation(urn);
    await supabase.from("models").update({ aps_urn: urn, status: "translating", progress: 0 }).eq("id", id);
    return NextResponse.json({ status: "translating" });
  } catch (e) {
    const message = (e as Error).message;
    await supabase.from("models").update({ status: "failed", error: message }).eq("id", id);
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
