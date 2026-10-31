import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { AdminShell } from "@/components/admin-shell";
import { createClient } from "@/lib/supabase/server";
import { ModelSpaceReader } from "./model-space-reader";
import { SpaceFileUpload } from "./space-upload";

export const metadata: Metadata = { title: "공간 등록" };

// 관리자 웹 — 공간 등록 (A-01, 결정 D-28). 기본은 올린 3D 모델에서 Room 을 읽어 자동 등록,
// 예비로 애드인에서 내보낸 공간 목록 파일. 둘 다 같은 미리보기 → [등록]
export default function SpacesPage({ params, searchParams }: PageProps<"/admin/[site]/spaces">) {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-slate-500">불러오는 중…</p>}>
      {Promise.all([params, searchParams]).then(([{ site }, query]) => (
        <AdminShell siteCode={site} tab="spaces">
          {({ site: s }) => <Spaces siteId={s.id} siteCode={s.code} autoStart={query.auto === "1"} />}
        </AdminShell>
      ))}
    </Suspense>
  );
}

async function Spaces({ siteId, siteCode, autoStart }: { siteId: string; siteCode: string; autoStart: boolean }) {
  const supabase = await createClient();
  const [{ count: spaces }, { count: tags }, { data: model }] = await Promise.all([
    supabase.from("spaces").select("id", { count: "exact", head: true }).eq("site_id", siteId),
    supabase.from("location_tags").select("id", { count: "exact", head: true }).eq("site_id", siteId).eq("active", true),
    supabase
      .from("models")
      .select("id, name, aps_urn, default_building_code, spaces_registered_at")
      .eq("site_id", siteId)
      .eq("active", true)
      .maybeSingle(),
  ]);
  const base = `/admin/${encodeURIComponent(siteCode)}`;

  return (
    <div className="flex flex-col gap-8">
      <p className="text-sm text-slate-600">
        지금 등록된 공간 <b>{spaces ?? 0}개</b> · QR 표식 <b>{tags ?? 0}개</b>
        {(tags ?? 0) > 0 && (
          <>
            {" — "}
            <Link href={`${base}/qr`} className="text-brand underline">
              QR 출력
            </Link>
          </>
        )}
      </p>

      <section className="flex flex-col gap-3">
        <h2 className="text-lg font-semibold">3D 모델에서 자동 등록</h2>
        {model?.aps_urn ? (
          <>
            <p className="text-sm text-slate-600">
              지금 3D 보기에 쓰는 모델 <b>{model.name}</b>의 Room을 읽어 공간으로 등록합니다. Revit에서 모델을 고쳤으면{" "}
              <Link href={`${base}/model`} className="text-brand underline">
                3D 모델
              </Link>
              에서 다시 올린 뒤 읽으세요.
              {model.spaces_registered_at && " 이 모델로 등록한 적이 있습니다 — 다시 등록하면 바뀐 것만 고칩니다."}
            </p>
            <ModelSpaceReader
              siteId={siteId}
              siteCode={siteCode}
              autoStart={autoStart}
              model={{ id: model.id, urn: model.aps_urn, name: model.name, defaultBuilding: model.default_building_code }}
            />
          </>
        ) : (
          <p className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm text-slate-600">
            아직 3D 모델이 없습니다.{" "}
            <Link href={`${base}/model`} className="font-semibold text-brand underline">
              3D 모델 올리기
            </Link>
            가 끝나면 여기서 Room을 읽어 공간을 등록합니다.
          </p>
        )}
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="text-lg font-semibold">예비: 애드인 내보내기 파일로 등록</h2>
        <SpaceFileUpload siteId={siteId} siteCode={siteCode} />
      </section>
    </div>
  );
}
