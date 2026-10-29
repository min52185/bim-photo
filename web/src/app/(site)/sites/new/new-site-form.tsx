"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { buttonClass, inputClass } from "@/components/auth-card";
import { createClient } from "@/lib/supabase/client";
import { describeError } from "@/lib/server-error";

// 서버 규칙과 같게 (003_service.sql create_site): 영문 대문자 · 숫자 · '-', 2 ~ 20자
const CODE_RULE = /^[A-Z0-9][A-Z0-9-]{1,19}$/;

export function NewSiteForm() {
  const router = useRouter();
  const [code, setCode] = useState("");
  const [error, setError] = useState<{ message: string; planLimit: boolean } | null>(null);
  const [pending, setPending] = useState(false);

  const normalized = code.trim().toUpperCase();
  const codeOk = CODE_RULE.test(normalized);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const name = String(new FormData(event.currentTarget).get("name")).trim();
    setPending(true);
    setError(null);

    const { error } = await createClient().rpc("create_site", { p_code: normalized, p_name: name });
    if (error) {
      setError(describeError(error));
      setPending(false);
      return;
    }
    router.push(`/admin/${encodeURIComponent(normalized)}`);
    router.refresh();
  }

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4">
      <label className="flex flex-col gap-1.5">
        <span className="text-sm font-semibold">공사명</span>
        <input name="name" required maxLength={60} placeholder="예: ○○아파트 신축공사" className={inputClass} />
        <span className="text-xs text-slate-500">보드판의 &ldquo;공사명&rdquo;으로 들어갑니다</span>
      </label>

      <label className="flex flex-col gap-1.5">
        <span className="text-sm font-semibold">현장 코드</span>
        <input
          name="code"
          required
          value={code}
          onChange={(e) => setCode(e.target.value)}
          placeholder="예: DEMO"
          autoCapitalize="characters"
          className={`${inputClass} font-mono uppercase`}
        />
        <span className={`text-xs ${code && !codeOk ? "text-red-600" : "text-slate-500"}`}>
          Revit <b>관리 → 프로젝트 정보 → 프로젝트 번호</b>와 똑같이 넣으세요. 영문 대문자 · 숫자 · -(하이픈), 2 ~ 20자.
          서비스 전체에서 하나뿐이라 이미 있는 코드는 쓸 수 없습니다
        </span>
      </label>

      {error && (
        <p className="text-sm text-red-600">
          {error.message}
          {error.planLimit && (
            <>
              {" "}
              <Link href="/pricing" className="underline">
                요금제 보기
              </Link>
            </>
          )}
        </p>
      )}
      <button type="submit" disabled={pending || !codeOk} className={buttonClass}>
        {pending ? "만드는 중…" : "현장 만들기"}
      </button>
    </form>
  );
}
