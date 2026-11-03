import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { AuthCard } from "@/components/auth-card";
import { ForgotForm } from "./forgot-form";

export const metadata: Metadata = { title: "비밀번호 찾기" };

// 비밀번호를 잊었을 때 재설정 메일 보내기 (C-05, 결정 D-40)
export default function ForgotPasswordPage() {
  return (
    <AuthCard
      title="비밀번호 찾기"
      footer={
        <Link href="/login" className="font-semibold text-brand">
          로그인으로 돌아가기
        </Link>
      }
    >
      <Suspense>
        <ForgotForm />
      </Suspense>
    </AuthCard>
  );
}
