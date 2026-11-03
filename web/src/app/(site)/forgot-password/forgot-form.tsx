"use client";

import { useSearchParams } from "next/navigation";
import { useState, type FormEvent } from "react";
import { authErrorText, buttonClass, Field, inputClass } from "@/components/auth-card";
import { createClient } from "@/lib/supabase/client";

export function ForgotForm() {
  const params = useSearchParams();
  const [sent, setSent] = useState(false);
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const email = String(new FormData(event.currentTarget).get("email")).trim();
    setPending(true);
    setError("");
    const { error } = await createClient().auth.resetPasswordForEmail(email, {
      redirectTo: `${window.location.origin}/auth/confirm?next=/reset-password`,
    });
    setPending(false);
    if (error) setError(authErrorText(error.message));
    else setSent(true);
  }

  // 가입한 이메일인지 알려주지 않는다
  if (sent) {
    return (
      <p className="rounded-lg bg-brand-soft p-3 text-sm">
        가입한 이메일이면 재설정 메일을 보냈습니다. <b>이 브라우저에서</b> 메일의 링크를 여세요. 메일이 없으면 스팸함을 확인하세요.
      </p>
    );
  }

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4">
      {params.get("expired") && (
        <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
          링크가 만료되었거나 다른 브라우저에서 열렸습니다. 다시 요청한 뒤 같은 브라우저에서 여세요.
        </p>
      )}
      <Field label="가입한 이메일">
        <input name="email" type="email" required autoComplete="email" className={inputClass} />
      </Field>
      {error && <p className="text-sm text-red-600">{error}</p>}
      <button type="submit" disabled={pending} className={buttonClass}>
        {pending ? "보내는 중…" : "재설정 메일 받기"}
      </button>
    </form>
  );
}
