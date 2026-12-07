import { NextResponse } from "next/server";
import { aiConfigured, matchBeforePhoto, type BeforeCandidate } from "@/lib/photo-ai";
import { createClient } from "@/lib/supabase/server";
import { supabaseUrl } from "@/lib/supabase/config";
import { workLabel } from "@/lib/work-types";

// 조치 후 사진에 맞는 조치 전 사진 찾기 (W-22, 결정 D-52). 올리기 전에 부르는 제안 기능이라 아무것도 저장하지 않는다.
// 후보는 같은 공간의 조치 필요 사진이다. 요청한 사람의 로그인으로 읽어 RLS가 구성원만 보여 준다
const MAX_BYTES = 1_500_000; // 방금 찍은 사진 (브라우저가 긴 변 1024px 로 줄여 보낸다)
const MAX_CANDIDATES = 8; // 사진이 많으면 AI 비용이 늘어 최근 것부터 이만큼만 본다
const day = new Intl.DateTimeFormat("ko-KR", { timeZone: "Asia/Seoul", month: "2-digit", day: "2-digit" });

export async function POST(request: Request) {
  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  if (!claims?.claims) return NextResponse.json({ error: "로그인이 필요합니다" }, { status: 401 });
  if (!aiConfigured()) return NextResponse.json({ error: "AI 추천이 아직 켜지지 않았습니다" }, { status: 503 });

  const form = await request.formData().catch(() => null);
  const spaceId = form?.get("space");
  const image = form?.get("image");
  if (typeof spaceId !== "string" || !(image instanceof Blob)) {
    return NextResponse.json({ error: "공간과 사진이 필요합니다" }, { status: 400 });
  }
  if (image.size === 0 || image.size > MAX_BYTES) {
    return NextResponse.json({ error: "사진이 너무 큽니다" }, { status: 413 });
  }

  // 아직 조치 완료 사진이 이어지지 않은 것을 앞에 둔다 — 같은 곳을 또 고칠 때보다 처음 고칠 때가 많다
  const { data: rows } = await supabase
    .from("photo_list")
    .select("id, display_path, work_type, work_detail, note, taken_at, has_fix")
    .eq("space_id", spaceId)
    .eq("action_state", "needed")
    .order("has_fix", { ascending: true })
    .order("taken_at", { ascending: false })
    .limit(MAX_CANDIDATES);
  if (!rows || rows.length === 0) return NextResponse.json({ photoId: null, confidence: "low", reason: "" });

  // 후보 사진은 저장소 주소(photos.ts 와 같은 공개 주소)에서 받는다
  const loaded = await Promise.all(
    rows.map(async (r): Promise<BeforeCandidate | null> => {
      try {
        const res = await fetch(`${supabaseUrl}/storage/v1/object/public/photos/${r.display_path}`, {
          signal: AbortSignal.timeout(10_000),
          cache: "no-store",
        });
        if (!res.ok) return null;
        return {
          id: r.id,
          image: new Uint8Array(await res.arrayBuffer()),
          label: [
            workLabel({ name: r.work_type, detail: r.work_detail }),
            r.note,
            day.format(new Date(r.taken_at)),
          ]
            .filter(Boolean)
            .join(" · "),
        };
      } catch {
        return null;
      }
    }),
  );
  const candidates = loaded.filter((c): c is BeforeCandidate => c !== null);

  try {
    const match = await matchBeforePhoto(new Uint8Array(await image.arrayBuffer()), candidates);
    return NextResponse.json(match, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 502 });
  }
}
