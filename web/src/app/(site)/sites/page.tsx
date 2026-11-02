import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { PushToggle } from "@/components/push-toggle";
import { requireUser } from "@/lib/auth";
import { ROLE_LABEL, type Role } from "@/lib/roles";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "내 현장" };

// 로그인 뒤 첫 화면 — 내가 속한 현장과 역할. 보기 권한은 RLS가 막는다 (D-26)
export default function SitesPage() {
  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-4 py-10">
      <div className="flex items-center justify-between gap-4">
        <h1 className="text-2xl font-bold">내 현장</h1>
        <Link href="/sites/new" className="rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-white hover:opacity-90">
          새 현장 만들기
        </Link>
      </div>
      <Suspense fallback={<p className="text-slate-500">현장 목록을 불러오는 중…</p>}>
        <SiteList />
      </Suspense>
    </div>
  );
}

type Membership = { role: Role; sites: { code: string; name: string } | null };

async function SiteList() {
  const user = await requireUser("/sites");
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("site_members")
    .select("role, sites (code, name)")
    .eq("user_id", user.id)
    .overrideTypes<Membership[], { merge: false }>();

  if (error) return <p className="text-red-600">현장 목록을 읽지 못했습니다: {error.message}</p>;

  const sites = (data ?? [])
    .filter((m): m is Membership & { sites: NonNullable<Membership["sites"]> } => m.sites !== null)
    .sort((a, b) => a.sites.code.localeCompare(b.sites.code));

  if (sites.length === 0) {
    return (
      <div className="rounded-xl border border-dashed border-slate-300 p-8 text-center text-slate-600">
        <p className="mb-2 font-semibold">아직 속한 현장이 없습니다</p>
        <p className="text-sm">새 현장을 만들거나, 관리자에게 받은 초대 링크를 여세요.</p>
      </div>
    );
  }

  return (
    <>
      <ul className="grid gap-4 sm:grid-cols-2">
        {sites.map(({ role, sites: site }) => (
          <li key={site.code} className="flex flex-col gap-4 rounded-xl border border-slate-200 p-5">
            <div>
              <p className="text-xs font-semibold text-slate-500">
                {site.code} · {ROLE_LABEL[role]}
              </p>
              <h2 className="text-lg font-semibold">{site.name}</h2>
            </div>
            <div className="flex flex-wrap gap-2 text-sm">
              <SiteLink href="/field">사진 올리기</SiteLink>
              <SiteLink href={`/photos/${encodeURIComponent(site.code)}`}>사진 보기</SiteLink>
              <SiteLink href={`/view/${encodeURIComponent(site.code)}`}>3D 보기</SiteLink>
              {role === "admin" && <SiteLink href={`/admin/${encodeURIComponent(site.code)}`}>관리</SiteLink>}
            </div>
          </li>
        ))}
      </ul>
      {sites.some((s) => s.role !== "supervisor") && <PushToggle />}
    </>
  );
}

function SiteLink({ href, children }: { href: string; children: string }) {
  return (
    <Link href={href} className="inline-flex min-h-11 items-center rounded-lg border border-slate-300 px-3 hover:bg-slate-50">
      {children}
    </Link>
  );
}
