import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { AuthCard } from "@/components/auth-card";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "로그인" };

// 이메일 · 비밀번호 로그인 (W-01). 로그인 뒤 ?next= 주소로 돌아간다 (QR · 사진 화면 · 초대 링크)
export default function LoginPage() {
  return (
    <AuthCard
      title="로그인"
      footer={
        <>
          처음이신가요?{" "}
          <Link href="/signup" className="font-semibold text-brand">
            무료로 시작하기
          </Link>
        </>
      }
    >
      <Suspense>
        <LoginForm />
      </Suspense>
    </AuthCard>
  );
}
