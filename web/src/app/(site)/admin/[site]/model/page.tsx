import type { Metadata } from "next";
import { Suspense } from "react";
import { AdminShell } from "@/components/admin-shell";
import { MODEL_COLUMNS, uploadsToday, type ModelRow } from "@/lib/models";
import { createClient } from "@/lib/supabase/server";
import { ModelPanel } from "./model-panel";

export const metadata: Metadata = { title: "3D 모델" };

// 관리자 웹 — 3D 모델 올리기 (V-05, V-07, 데이터 형식 15장, 결정 D-28)
// 순서: 모델 준비(Revit) → 여기서 올리기 · 변환 → 공간 자동 등록 → QR 출력
export default function ModelPage({ params }: PageProps<"/admin/[site]/model">) {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-slate-500">불러오는 중…</p>}>
      {params.then(({ site }) => (
        <AdminShell siteCode={site} tab="model">
          {({ site: s }) => <Models siteId={s.id} siteCode={s.code} />}
        </AdminShell>
      ))}
    </Suspense>
  );
}

async function loadModels(siteId: string) {
  const supabase = await createClient();
  const [{ data: models }, { data: buildings }] = await Promise.all([
    supabase.from("models").select(MODEL_COLUMNS).eq("site_id", siteId).order("created_at", { ascending: false }).limit(10),
    supabase.from("buildings").select("code").eq("site_id", siteId).order("code"),
  ]);
  const rows = (models ?? []) as ModelRow[];
  return { models: rows, buildings: (buildings ?? []).map((b) => b.code as string), today: uploadsToday(rows) };
}

async function Models({ siteId, siteCode }: { siteId: string; siteCode: string }) {
  const { models, buildings, today } = await loadModels(siteId);
  // 기본 동: 지난번 모델에 넣은 값, 없으면 등록된 첫 동
  const defaultBuilding = models[0]?.default_building_code ?? buildings[0] ?? "";
  return (
    <ModelPanel
      siteId={siteId}
      siteCode={siteCode}
      initialModels={models}
      buildings={buildings}
      defaultBuilding={defaultBuilding}
      today={today}
    />
  );
}
