import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { requireUser } from "@/lib/auth";
import type { Role } from "@/lib/roles";
import { createClient } from "@/lib/supabase/server";
import { FieldApp, type FieldSite } from "./field-app";

export const metadata: Metadata = { title: "사진 올리기" };

// 현장 웹 — 사진 올리기 (W-01 ~ W-15, 데이터 형식 7장). 폰에서 쓴다
export default function FieldPage() {
  return (
    <Suspense fallback={<p className="p-4 text-sm text-slate-500">불러오는 중…</p>}>
      <Field />
    </Suspense>
  );
}

type Row = { role: Role; sites: { id: string; code: string; name: string } | null };

async function Field() {
  const user = await requireUser("/field");
  const supabase = await createClient();
  const { data } = await supabase
    .from("site_members")
    .select("role, sites (id, code, name)")
    .eq("user_id", user.id)
    .overrideTypes<Row[], { merge: false }>();
  const sites: FieldSite[] = (data ?? [])
    .flatMap((m) => (m.sites ? [{ ...m.sites, role: m.role }] : []))
    .sort((a, b) => a.code.localeCompare(b.code));

  if (sites.length === 0) {
    return (
      <div className="mx-auto max-w-md px-4 py-10 text-center text-slate-600">
        <p className="mb-2 font-semibold">아직 속한 현장이 없습니다</p>
        <p className="text-sm">
          관리자에게 받은 초대 링크를 열거나,{" "}
          <Link href="/sites/new" className="text-brand underline">
            새 현장을 만드세요
          </Link>
          .
        </p>
      </div>
    );
  }
  return <FieldApp sites={sites} author={user.name} />;
}
