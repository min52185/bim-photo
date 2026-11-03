import type { Metadata } from "next";
import { headers } from "next/headers";
import QRCode from "qrcode";
import { Suspense } from "react";
import { AdminShell } from "@/components/admin-shell";
import { readAll } from "@/lib/read-all";
import { isLocalOrigin, siteOrigin } from "@/lib/site-origin";
import { spaceLabel } from "@/lib/sites";
import { createClient } from "@/lib/supabase/server";
import { QrSheet, type QrCard } from "./qr-sheet";

export const metadata: Metadata = { title: "QR 출력" };

// 관리자 웹 — QR 출력 (A-02, Q-01, Q-02). QR 내용은 https://<사이트>/q/{code} (데이터 형식 6장)
export default function QrPage({ params }: PageProps<"/admin/[site]/qr">) {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-slate-500">QR을 만드는 중…</p>}>
      {params.then(({ site }) => (
        <AdminShell siteCode={site} tab="qr">
          {({ site: s }) => <Cards siteId={s.id} siteName={s.name} />}
        </AdminShell>
      ))}
    </Suspense>
  );
}

const byText = (a: string, b: string) => a.localeCompare(b, "ko", { numeric: true });

type SpaceRow = { id: string; building_id: string; room_number: string; name: string; level: string | null; unit: string | null };

async function Cards({ siteId, siteName }: { siteId: string; siteName: string }) {
  const supabase = await createClient();
  const origin = siteOrigin(await headers());

  const [{ data: buildings }, spaces, tags] = await Promise.all([
    supabase.from("buildings").select("id, code, name").eq("site_id", siteId),
    readAll<SpaceRow>((from, to) =>
      supabase
        .from("spaces")
        .select("id, building_id, room_number, name, level, unit")
        .eq("site_id", siteId)
        .order("id")
        .range(from, to),
    ),
    readAll<{ code: string; space_id: string }>((from, to) =>
      supabase
        .from("location_tags")
        .select("code, space_id")
        .eq("site_id", siteId)
        .eq("kind", "qr")
        .eq("active", true)
        .order("id")
        .range(from, to),
    ),
  ]);
  const buildingOf = new Map((buildings ?? []).map((b) => [b.id, b]));
  const spaceOf = new Map(spaces.map((s) => [s.id, s]));

  const cards: QrCard[] = await Promise.all(
    tags.flatMap((t) => {
      const s = spaceOf.get(t.space_id);
      const b = s && buildingOf.get(s.building_id);
      if (!s || !b) return [];
      const url = `${origin}/q/${t.code}`;
      return [
        QRCode.toString(url, { type: "svg", margin: 1, errorCorrectionLevel: "M" }).then((svg) => ({
          code: t.code,
          url,
          svg,
          building: b.name,
          level: s.level ?? "",
          unit: s.unit ?? "",
          roomNumber: s.room_number,
          label: spaceLabel(b.name, s),
        })),
      ];
    }),
  );
  cards.sort(
    (a, b) => byText(a.building, b.building) || byText(a.level, b.level) || byText(a.unit, b.unit) || byText(a.roomNumber, b.roomNumber),
  );

  if (cards.length === 0) {
    return <p className="text-sm text-slate-600">아직 QR 표식이 없습니다. [공간 등록]에서 공간을 먼저 등록하세요.</p>;
  }
  return <QrSheet cards={cards} siteName={siteName} localOrigin={isLocalOrigin(origin) ? origin : null} />;
}
