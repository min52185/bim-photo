"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { createClient } from "@/lib/supabase/client";

/**
 * 볼 권한이 없는 현장일 때 지금 계정을 보여주고 다른 계정으로 바꿔 로그인한다 (P-17).
 * Revit 패널 · 3D 옆 패널(embed=1)에는 위쪽 줄의 로그아웃이 없어서 여기서만 계정을 바꿀 수 있다
 */
export function SwitchAccount({ email, nextPath }: { email: string; nextPath: string }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);

  async function switchAccount() {
    setPending(true);
    // 이 브라우저(패널)만 로그아웃 — 같은 계정으로 로그인한 폰 · 다른 PC는 그대로 둔다
    await createClient().auth.signOut({ scope: "local" });
    // 로그인 쿠키가 지워졌으니 src/proxy.ts 가 로그인 화면을 그대로 보여준다. 로그인하면 이 화면으로 돌아온다
    router.replace(`/login?next=${encodeURIComponent(nextPath)}`);
    router.refresh();
  }

  return (
    <div className="mt-3 flex flex-col gap-2 border-t border-amber-200 pt-3 sm:flex-row sm:items-center sm:justify-between">
      <p className="text-amber-900">
        지금 로그인한 계정: <b className="break-all">{email || "이메일 없음"}</b>
      </p>
      <button
        type="button"
        onClick={switchAccount}
        disabled={pending}
        className="min-h-11 shrink-0 rounded-lg border border-amber-400 bg-white px-4 font-semibold text-amber-900 hover:bg-amber-100 disabled:opacity-50"
      >
        {pending ? "로그아웃하는 중…" : "다른 계정으로 로그인"}
      </button>
    </div>
  );
}
