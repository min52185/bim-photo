import { NextResponse } from "next/server";
import webpush from "web-push";
import { locationLabel } from "@/lib/field-location";
import { createClient } from "@/lib/supabase/server";
import { workLabel } from "@/lib/work-types";

// 긴급 사진 알림 보내기 (W-18, 데이터 형식 18장, 결정 D-38).
// 올린 사람의 로그인으로 받는 사람을 읽는다. 누가 받는지 · 한 번만 보내는지는 서버 함수가 정한다
export async function POST(_request: Request, { params }: RouteContext<"/api/photos/[id]/urgent">) {
  const { id } = await params;
  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  if (!claims?.claims) return NextResponse.json({ error: "로그인이 필요합니다" }, { status: 401 });

  const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  const privateKey = process.env.VAPID_PRIVATE_KEY;
  const subject = process.env.VAPID_SUBJECT;
  if (!publicKey || !privateKey || !subject) {
    return NextResponse.json({ error: "알림 설정이 아직 끝나지 않았습니다" }, { status: 503 });
  }

  const { data: photo } = await supabase
    .from("photo_list")
    .select("site_code, building_code, building_name, level, unit, room_number, space_name, category_key, work_type, work_detail, note")
    .eq("id", id)
    .maybeSingle();
  if (!photo) return NextResponse.json({ error: "사진을 찾을 수 없습니다" }, { status: 404 });

  const { data: recipients, error } = await supabase.rpc("urgent_recipients", { p_photo_id: id });
  if (error) {
    const status = error.code === "23505" ? 409 : error.code === "42501" ? 403 : 400;
    return NextResponse.json({ error: error.message }, { status });
  }

  const list = (recipients ?? []) as { user_id: string; endpoint: string | null; p256dh: string | null; auth: string | null }[];
  const place = locationLabel(photo.building_name, {
    level: photo.level,
    unit: photo.unit,
    name: photo.space_name,
  });
  const url = `/photos/${encodeURIComponent(photo.site_code)}?${new URLSearchParams({
    b: photo.building_code,
    r: photo.room_number,
    scope: "space",
    photo: id,
  })}`;
  const payload = JSON.stringify({
    title: `긴급 · ${photo.category_key.replaceAll(",", " · ")}`,
    body: [place, workLabel({ name: photo.work_type, detail: photo.work_detail }), photo.note].filter(Boolean).join(" · "),
    tag: id,
    url,
  });

  const delivered = new Set<string>();
  const gone: string[] = [];
  await Promise.all(
    list.map(async (r) => {
      if (!r.endpoint || !r.p256dh || !r.auth) return;
      try {
        await webpush.sendNotification({ endpoint: r.endpoint, keys: { p256dh: r.p256dh, auth: r.auth } }, payload, {
          TTL: 60 * 60,
          urgency: "high",
          vapidDetails: { subject, publicKey, privateKey },
        });
        delivered.add(r.user_id);
      } catch (e) {
        // 브라우저에서 사라진 구독은 지운다. 나머지 실패는 다음 알림 때 다시 시도된다
        const code = (e as { statusCode?: number }).statusCode;
        if (code === 404 || code === 410) gone.push(r.endpoint);
      }
    }),
  );

  const people = new Set(list.map((r) => r.user_id)).size;
  await supabase.rpc("record_urgent_alert", {
    p_photo_id: id,
    p_people: people,
    p_delivered: delivered.size,
    p_gone: gone,
  });
  return NextResponse.json({ people, delivered: delivered.size }, { headers: { "Cache-Control": "no-store" } });
}
