"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { authErrorText, buttonClass, Field, inputClass } from "@/components/auth-card";
import { createClient } from "@/lib/supabase/client";

export function ResetForm() {
  const router = useRouter();
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const password = String(form.get("password"));
    if (password !== String(form.get("again"))) {
      setError("두 비밀번호가 다릅니다");
      return;
    }
    setPending(true);
    setError("");
    const { error } = await createClient().auth.updateUser({ password });
    if (error) {
      setError(authErrorText(error.message));
      setPending(false);
      return;
    }
    router.replace("/sites");
    router.refresh();
  }

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4">
      <Field label="새 비밀번호" hint="6자 이상">
        <input name="password" type="password" required minLength={6} autoComplete="new-password" className={inputClass} />
      </Field>
      <Field label="한 번 더">
        <input name="again" type="password" required minLength={6} autoComplete="new-password" className={inputClass} />
      </Field>
      {error && <p className="text-sm text-red-600">{error}</p>}
      <button type="submit" disabled={pending} className={buttonClass}>
        {pending ? "바꾸는 중…" : "비밀번호 바꾸기"}
      </button>
    </form>
  );
}
