import Link from "next/link";
import { Suspense } from "react";
import { getCurrentUser } from "@/lib/auth";
import { LogoutButton } from "./logout-button";

/** 평면 안의 한 방을 고른 모양 — 서비스가 하는 일을 그대로 그린 표시 */
function LogoMark() {
  return (
    <svg viewBox="0 0 20 20" className="h-5 w-5" aria-hidden>
      <path d="M1 1h18v18H1z" fill="none" stroke="currentColor" strokeWidth="1.5" />
      <path d="M1 12h11V1" fill="none" stroke="currentColor" strokeWidth="1.5" />
      <rect x="12.75" y="12.75" width="5.5" height="5.5" className="fill-signal" />
    </svg>
  );
}

/** 모든 화면 위쪽 줄. 로그인 정보는 요청 때 읽으므로 Suspense 안에서 따로 채운다 (Cache Components) */
export function SiteHeader() {
  return (
    <header className="bg-white text-slate-900 shadow-[0_1px_0_var(--color-slate-200)] print:hidden">
      <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-4 px-4">
        <Link href="/" className="flex items-center gap-2 text-lg font-bold text-brand">
          <LogoMark />
          빔스타그램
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
      <nav className="flex items-center gap-5 text-sm">
        <Link href="/pricing" className="text-slate-600 hover:text-brand">
          요금제
        </Link>
        <Link href="/login" className="rounded-full bg-brand-soft px-4 py-1.5 font-medium text-brand hover:bg-brand hover:text-white">
          로그인
        </Link>
      </nav>
    );
  }
  return (
    <nav className="flex items-center gap-5 text-sm">
      <Link href="/sites" className="text-slate-600 hover:text-brand">
        내 현장
      </Link>
      <span className="hidden text-slate-600 sm:inline">{user.name}</span>
      <LogoutButton />
    </nav>
  );
}
