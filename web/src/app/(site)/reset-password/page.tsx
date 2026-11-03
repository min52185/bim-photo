import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { AuthCard } from "@/components/auth-card";
import { getCurrentUser } from "@/lib/auth";
import { ResetForm } from "./reset-form";

export const metadata: Metadata = { title: "새 비밀번호" };

// 재설정 메일의 링크로 로그인된 뒤 새 비밀번호를 정한다 (C-05, 결정 D-40)
export default function ResetPasswordPage() {
  return (
    <AuthCard title="새 비밀번호">
      <Suspense fallback={<p className="text-sm text-slate-500">확인하는 중…</p>}>
        <Reset />
      </Suspense>
    </AuthCard>
  );
}

async function Reset() {
  const user = await getCurrentUser();
  if (user) return <ResetForm />;
  return (
    <p className="text-sm text-slate-600">
      재설정 링크가 만료되었습니다.{" "}
      <Link href="/forgot-password" className="font-semibold text-brand">
        다시 요청하기
      </Link>
    </p>
  );
}
