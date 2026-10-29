import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { AdminShell } from "@/components/admin-shell";
import { createClient } from "@/lib/supabase/server";
import { SpaceUpload } from "./space-upload";

export const metadata: Metadata = { title: "공간 등록" };

// 관리자 웹 — 공간 등록 (A-01). 지금은 애드인에서 내보낸 공간 목록 파일로,
// 12단계부터는 모델을 올리면 같은 미리보기로 자동 등록 (결정 D-28)
export default function SpacesPage({ params }: PageProps<"/admin/[site]/spaces">) {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-slate-500">불러오는 중…</p>}>
      {params.then(({ site }) => (
        <AdminShell siteCode={site} tab="spaces">
          {({ site: s }) => <Spaces siteId={s.id} siteCode={s.code} />}
        </AdminShell>
      ))}
    </Suspense>
  );
}

async function Spaces({ siteId, siteCode }: { siteId: string; siteCode: string }) {
  const supabase = await createClient();
  const { count: spaces } = await supabase.from("spaces").select("id", { count: "exact", head: true }).eq("site_id", siteId);
  const { count: tags } = await supabase
    .from("location_tags")
    .select("id", { count: "exact", head: true })
    .eq("site_id", siteId)
    .eq("active", true);

  return (
    <div className="flex flex-col gap-6">
      <p className="text-sm text-slate-600">
        지금 등록된 공간 <b>{spaces ?? 0}개</b> · QR 표식 <b>{tags ?? 0}개</b>
        {(tags ?? 0) > 0 && (
          <>
            {" — "}
            <Link href={`/admin/${encodeURIComponent(siteCode)}/qr`} className="text-brand underline">
              QR 출력
            </Link>
          </>
        )}
      </p>
      <SpaceUpload siteId={siteId} siteCode={siteCode} />
    </div>
  );
}
