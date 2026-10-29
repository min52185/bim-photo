import Link from "next/link";
import { Suspense } from "react";
import { getCurrentUser } from "@/lib/auth";
import { LogoutButton } from "./logout-button";

/** 모든 화면 위쪽 줄. 로그인 정보는 요청 때 읽으므로 Suspense 안에서 따로 채운다 (Cache Components) */
export function SiteHeader() {
  return (
    <header className="border-b border-slate-200 print:hidden">
      <div className="mx-auto flex h-14 max-w-5xl items-center justify-between gap-4 px-4">
        <Link href="/" className="font-bold text-brand">
          BIM 현장사진
        </Link>
        <Suspense fallback={<span className="h-5 w-24" />}>
          <UserMenu />
        </Suspense>
      </div>
    </header>
  );
}

async function UserMenu() {
  const user = await getCurrentUser();
  if (!user) {
    return (
      <nav className="flex items-center gap-4 text-sm">
        <Link href="/pricing" className="text-slate-600 hover:text-slate-900">
          요금제
        </Link>
        <Link href="/login" className="text-slate-600 hover:text-slate-900">
          로그인
        </Link>
      </nav>
    );
  }
  return (
    <nav className="flex items-center gap-4 text-sm">
      <Link href="/sites" className="text-slate-600 hover:text-slate-900">
        내 현장
      </Link>
      <span className="hidden text-slate-500 sm:inline">{user.name}</span>
      <LogoutButton />
    </nav>
  );
}
