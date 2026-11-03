"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState, type FormEvent } from "react";
import { authErrorText, buttonClass, Field, inputClass } from "@/components/auth-card";
import { createClient } from "@/lib/supabase/client";
import { safeNextPath } from "@/lib/next-path";

export function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const next = safeNextPath(params.get("next"));
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setPending(true);
    setError("");

    const { error } = await createClient().auth.signInWithPassword({
      email: String(form.get("email")).trim(),
      password: String(form.get("password")),
    });
    if (error) {
      setError(authErrorText(error.message));
      setPending(false);
      return;
    }
    router.replace(next);
    router.refresh();
  }

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4">
      <Field label="이메일">
        <input name="email" type="email" required autoComplete="email" defaultValue={params.get("email") ?? ""} className={inputClass} />
      </Field>
      <Field label="비밀번호">
        <input name="password" type="password" required autoComplete="current-password" className={inputClass} />
      </Field>
      {error && <p className="text-sm text-red-600">{error}</p>}
      <button type="submit" disabled={pending} className={buttonClass}>
        {pending ? "로그인 중…" : "로그인"}
      </button>
      <Link href="/forgot-password" className="text-center text-sm text-slate-600 underline underline-offset-2">
        비밀번호를 잊으셨나요?
      </Link>
    </form>
  );
}
