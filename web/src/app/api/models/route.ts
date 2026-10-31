import { NextResponse } from "next/server";
import { signedUploadUrls } from "@/lib/aps";
import { buildingCodeProblem, modelFileProblem } from "@/lib/models";
import { createClient } from "@/lib/supabase/server";

// 모델 올리기 시작 (V-07, 데이터 형식 15장 2번)
// 관리자 본인의 로그인으로 models 한 줄(uploading)을 넣는다 — 관리자인지 · 하루 한도는 서버(RLS · 트리거)가 검사.
// 그다음 Autodesk 서명 주소를 받아 돌려준다. 파일은 브라우저가 이 주소로 직접 올린다 (사이트 서버를 지나지 않음)
export async function POST(request: Request) {
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getClaims();
  if (!auth?.claims) return NextResponse.json({ error: "로그인이 필요합니다" }, { status: 401 });

  const body = (await request.json().catch(() => null)) as { siteId?: unknown; name?: unknown; size?: unknown; building?: unknown } | null;
  const siteId = typeof body?.siteId === "string" ? body.siteId : "";
  const name = typeof body?.name === "string" ? body.name.trim().slice(0, 200) : "";
  const size = typeof body?.size === "number" ? body.size : 0;
  const building = typeof body?.building === "string" ? body.building.trim() : "";
  const problem = (!siteId && "현장이 없습니다") || modelFileProblem(name, size) || buildingCodeProblem(building);
  if (problem) return NextResponse.json({ error: problem }, { status: 400 });

  const id = crypto.randomUUID();
  const objectKey = `${siteId}_${id}.rvt`; // 저장소 안의 이름 규칙 (data-model.md 2장)
  const { error } = await supabase
    .from("models")
    .insert({ id, site_id: siteId, name, default_building_code: building, object_key: objectKey });
  if (error) {
    if (error.hint === "plan_limit") return NextResponse.json({ error: error.message, planLimit: true }, { status: 429 });
    if (error.code === "42501") return NextResponse.json({ error: "이 현장의 관리자만 모델을 올릴 수 있습니다" }, { status: 403 });
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  try {
    return NextResponse.json({ id, ...(await signedUploadUrls(objectKey, size)) }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    const message = (e as Error).message;
    await supabase.from("models").update({ status: "failed", error: message }).eq("id", id);
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
