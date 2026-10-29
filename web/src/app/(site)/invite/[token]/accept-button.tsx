"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { buttonClass } from "@/components/auth-card";
import { createClient } from "@/lib/supabase/client";

/** 초대 받기 — 서버 함수 accept_invitation 이 링크와 로그인한 이메일을 다시 확인한다 */
export function AcceptInviteButton({ token, siteName }: { token: string; siteName: string }) {
  const router = useRouter();
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  async function accept() {
    setPending(true);
    setError("");
    const { error } = await createClient().rpc("accept_invitation", { p_token: token });
    if (error) {
      setError(error.message);
      setPending(false);
      return;
    }
    router.push("/sites");
    router.refresh();
  }

  return (
    <div className="flex flex-col gap-2">
      <button type="button" onClick={accept} disabled={pending} className={buttonClass}>
        {pending ? "받는 중…" : `${siteName}에 참여하기`}
      </button>
      {error && <p className="text-sm text-red-600">{error}</p>}
    </div>
  );
}
