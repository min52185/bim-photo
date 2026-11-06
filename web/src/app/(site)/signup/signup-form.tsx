"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useState, type FormEvent } from "react";
import { authErrorText, buttonClass, inputClass, Field } from "@/components/auth-card";
import { createClient } from "@/lib/supabase/client";
import { safeNextPath } from "@/lib/next-path";

export function SignupForm() {
  const router = useRouter();
  const params = useSearchParams();
  // 초대 링크에서 왔으면 가입 뒤 그 링크로 돌아간다 (A-03). 아니면 내 현장(현장 만들기)
  const next = safeNextPath(params.get("next"));
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const name = String(form.get("name")).trim();
    setPending(true);
    setError("");

    const { data, error } = await createClient().auth.signUp({
      email: String(form.get("email")).trim(),
      password: String(form.get("password")),
      // 서버 트리거(handle_new_user)가 이 이름으로 profiles 를 만든다 — 보드판 "작성자"
      options: { data: { display_name: name } },
    });
    if (error) {
      setError(authErrorText(error.message));
      setPending(false);
      return;
    }
    if (!data.session) {
      // 대시보드에서 이메일 확인이 켜져 있으면 세션이 없다 (supabase/README.md 1-2)
      setError("가입은 됐지만 바로 로그인되지 않았습니다. 관리자에게 이메일 확인 설정을 알려주세요");
      setPending(false);
      return;
    }
    router.replace(next);
    router.refresh();
  }

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4">
      <Field label="이름" hint="보드판의 작성자로 들어갑니다">
        <input name="name" required maxLength={30} autoComplete="name" className={inputClass} />
      </Field>
      <Field label="이메일">
        <input name="email" type="email" required autoComplete="email" defaultValue={params.get("email") ?? ""} className={inputClass} />
      </Field>
      <Field label="비밀번호" hint="6자 이상">
        <input name="password" type="password" required minLength={6} autoComplete="new-password" className={inputClass} />
      </Field>
      {error && <p className="text-sm text-red-600">{error}</p>}
      <button type="submit" disabled={pending} className={buttonClass}>
        {pending ? "가입 중…" : "가입하고 시작하기"}
      </button>
      <p className="text-xs text-slate-500">무료 체험으로 시작 · 결제 정보는 받지 않습니다</p>
    </form>
  );
}
