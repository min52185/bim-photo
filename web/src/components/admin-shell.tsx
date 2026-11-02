import Link from "next/link";
import type { ReactNode } from "react";
import { requireUser } from "@/lib/auth";
import { getMembership, type Membership } from "@/lib/sites";

const TABS = [
  { key: "members", label: "구성원", path: "" },
  { key: "model", label: "3D 모델", path: "/model" },
  { key: "spaces", label: "공간 등록", path: "/spaces" },
  { key: "qr", label: "QR 출력", path: "/qr" },
] as const;

export type AdminTab = (typeof TABS)[number]["key"];

/**
 * 관리자 웹 화면의 틀. 그 현장 관리자가 아니면 내용 대신 안내를 보여준다.
 * 화면에서 막는 것은 편의이고, 실제 권한은 서버(RLS · 함수)가 다시 확인한다
 */
export async function AdminShell({
  siteCode,
  tab,
  children,
}: {
  siteCode: string;
  tab: AdminTab;
  children: (membership: Membership) => ReactNode;
}) {
  const base = `/admin/${encodeURIComponent(siteCode)}`;
  const user = await requireUser(base + TABS.find((t) => t.key === tab)!.path);
  const membership = await getMembership(user.id, siteCode);

  if (!membership || membership.role !== "admin") {
    return (
      <div className="mx-auto w-full max-w-3xl px-4 py-10">
        <p className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
          {membership ? "이 현장의 관리자만 볼 수 있습니다" : `등록되지 않았거나 볼 권한이 없는 현장입니다 (${siteCode})`}
        </p>
      </div>
    );
  }

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-4 py-8">
      <div className="flex flex-col gap-3 print:hidden">
        <div>
          <p className="text-xs font-semibold text-slate-500">관리자 · {membership.site.code}</p>
          <h1 className="text-2xl font-bold">{membership.site.name}</h1>
        </div>
        <nav className="flex gap-1 border-b border-slate-200">
          {TABS.map((t) => (
            <Link
              key={t.key}
              href={base + t.path}
              className={`-mb-px border-b-2 px-3 py-2 text-sm ${
                t.key === tab ? "border-brand font-semibold text-brand" : "border-transparent text-slate-600 hover:text-slate-900"
              }`}
            >
              {t.label}
            </Link>
          ))}
        </nav>
      </div>
      {children(membership)}
    </div>
  );
}
