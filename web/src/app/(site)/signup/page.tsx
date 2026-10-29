import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { AuthCard } from "@/components/auth-card";
import { SignupForm } from "./signup-form";

export const metadata: Metadata = { title: "무료로 시작하기" };

// 회원 가입 (C-02). 이메일 확인 없이 바로 로그인된다 (D-27)
export default function SignupPage() {
  return (
    <AuthCard
      title="무료로 시작하기"
      footer={
        <>
          이미 계정이 있나요?{" "}
          <Link href="/login" className="font-semibold text-brand">
            로그인
          </Link>
        </>
      }
    >
      <Suspense>
        <SignupForm />
      </Suspense>
    </AuthCard>
  );
}
