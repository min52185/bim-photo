import type { Metadata } from "next";
import { Suspense } from "react";
import { LiveRefresh } from "@/components/live-refresh";
import { requireUser } from "@/lib/auth";
import { readAll } from "@/lib/read-all";
import { categoriesFor } from "@/lib/roles";
import { getMembership } from "@/lib/sites";
import { createClient } from "@/lib/supabase/server";
import type { PhotoStat } from "@/lib/view-filter";
import { ModelViewer, type RoomInfo } from "./model-viewer";

export const metadata: Metadata = { title: "3D 보기" };

// 웹 3D 보기 /view/{현장 코드} (V-01 ~ V-04, V-09, 데이터 형식 13장, 결정 D-23 · D-29)
// 왼쪽은 Autodesk 뷰어, 오른쪽은 사진 화면(/photos …&embed=1) — Revit 패널과 같은 화면 (D-24)
export default function ViewPage({ params }: PageProps<"/view/[site]">) {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-slate-500">3D 보기를 준비하는 중…</p>}>
      {params.then(({ site }) => (
        <ViewScreen siteCode={site} />
      ))}
    </Suspense>
  );
}

type PhotoRow = { building_code: string; room_number: string; category_key: string; action_state: PhotoStat["a"]; work_type: string; is_urgent: boolean; has_fix: boolean };
type SpaceRow = { building_id: string; room_number: string; name: string; level: string | null; unit: string | null };

async function ViewScreen({ siteCode }: { siteCode: string }) {
  const user = await requireUser(`/view/${encodeURIComponent(siteCode)}`);
  const membership = await getMembership(user.id, siteCode);
  if (!membership) return <Message>{`등록되지 않았거나 볼 권한이 없는 현장입니다 (${siteCode})`}</Message>;
  const { site, role } = membership;

  const supabase = await createClient();
  const { data: models } = await supabase
    .from("models")
    .select("aps_urn, default_building_code, status, progress, active, created_at")
    .eq("site_id", site.id)
    .order("created_at", { ascending: false })
    .limit(5);
  const model = (models ?? []).find((m) => m.active);
  if (!model?.aps_urn) {
    const latest = models?.[0];
    return (
      <Message>
        3D 모델이 등록되지 않은 현장입니다.
        {latest?.status === "translating" && ` 지금 변환 중입니다 (${latest.progress}%). 잠시 뒤 새로고침하세요.`}
        {latest?.status === "uploading" && " 지금 모델을 올리는 중입니다. 잠시 뒤 새로고침하세요."}
      </Message>
    );
  }

  // 색칠용: 현장 사진의 (동, Room 번호, 분류, 조치 상태, 공종, 긴급) — 보기는 구성원만 (RLS)
  const photos = await readAll<PhotoRow>((from, to) =>
    supabase
      .from("photo_list")
      .select("building_code, room_number, category_key, action_state, work_type, is_urgent, has_fix")
      .eq("site_code", site.code)
      .order("id")
      .range(from, to),
  );
  const stats: PhotoStat[] = photos.map((p) => ({
    b: p.building_code,
    r: p.room_number,
    c: p.category_key,
    a: p.action_state,
    w: p.work_type,
    u: p.is_urgent,
    f: p.has_fix,
  }));

  // 서버에 등록된 공간 — 이름 · 층 (층을 고르면 그 층 공간만 목록 · 숫자 표시)
  const [{ data: buildings }, spaces] = await Promise.all([
    supabase.from("buildings").select("id, code").eq("site_id", site.id),
    readAll<SpaceRow>((from, to) =>
      supabase
        .from("spaces")
        .select("building_id, room_number, name, level, unit")
        .eq("site_id", site.id)
        .order("id")
        .range(from, to),
    ),
  ]);
  const codeOf = new Map((buildings ?? []).map((b) => [b.id, b.code]));
  const rooms: RoomInfo[] = spaces.map((s) => ({
    b: codeOf.get(s.building_id) ?? "",
    r: s.room_number,
    name: s.name,
    level: s.level ?? "",
    unit: s.unit ?? "",
  }));

  return (
    <>
      {/* 사진이 바뀌면 숫자 · 색 · 공간 목록을 새로고침 없이 고친다. 3D 화면 각도와 고른 방은 그대로 (D-45) */}
      <LiveRefresh siteId={site.id} />
      <ModelViewer
        siteCode={site.code}
        siteName={site.name}
        urn={model.aps_urn}
        defaultBuilding={model.default_building_code}
        photos={stats}
        rooms={rooms}
        categories={categoriesFor(role)}
      />
    </>
  );
}

function Message({ children }: { children: React.ReactNode }) {
  return (
    <div className="mx-auto w-full max-w-3xl px-4 py-10">
      <p className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">{children}</p>
    </div>
  );
}
