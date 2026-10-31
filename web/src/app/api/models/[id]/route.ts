import { NextResponse } from "next/server";
import { translationStatus } from "@/lib/aps";
import { MODEL_COLUMNS, STALE_UPLOAD_MS, type ModelRow } from "@/lib/models";
import { createClient } from "@/lib/supabase/server";

// 모델 상태 (V-07, 데이터 형식 15장 5번). 관리자 화면이 10초마다 부른다.
// 변환 중이면 Autodesk 변환 상태를 읽어 기록을 고친다. 끝나면 ready + 이 현장의 3D 모델(active)로 —
// 이전 모델은 서버 트리거가 내린다. 기록을 고치는 것은 관리자만 되고, 구성원은 상태만 본다 (RLS)
export async function GET(_request: Request, ctx: RouteContext<"/api/models/[id]">) {
  const { id } = await ctx.params;
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getClaims();
  if (!auth?.claims) return NextResponse.json({ error: "로그인이 필요합니다" }, { status: 401 });

  const { data } = await supabase.from("models").select(`${MODEL_COLUMNS}, aps_urn`).eq("id", id).maybeSingle();
  if (!data) return NextResponse.json({ error: "모델이 없거나 볼 권한이 없습니다" }, { status: 404 });
  const { aps_urn: urn, ...model } = data as ModelRow & { aps_urn: string | null };

  let patch: Partial<ModelRow> | null = null;
  if (model.status === "uploading" && Date.now() - Date.parse(model.created_at) > STALE_UPLOAD_MS) {
    patch = { status: "failed", error: "올리기가 끝나지 않았습니다 (화면을 닫았거나 연결이 끊김). 다시 올리세요" };
  } else if (model.status === "translating" && urn) {
    try {
      const t = await translationStatus(urn);
      if (t.status === "success") patch = { status: "ready", progress: 100, active: true };
      else if (t.status === "failed" || t.status === "timeout")
        patch = { status: "failed", error: `변환 실패 (${t.status}) ${t.message}`.trim() };
      else if (Math.min(t.progress, 99) !== model.progress) patch = { progress: Math.min(t.progress, 99) };
    } catch (e) {
      // Autodesk 쪽이 잠깐 안 되면 다음 확인 때 다시 본다. 변환은 Autodesk 서버에서 계속된다
      return NextResponse.json({ ...model, note: (e as Error).message }, { headers: { "Cache-Control": "no-store" } });
    }
  }

  if (patch) {
    const { data: updated } = await supabase.from("models").update(patch).eq("id", id).select(MODEL_COLUMNS).maybeSingle();
    return NextResponse.json(updated ?? { ...model, ...patch }, { headers: { "Cache-Control": "no-store" } });
  }
  return NextResponse.json(model, { headers: { "Cache-Control": "no-store" } });
}
