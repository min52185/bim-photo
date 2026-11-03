import type { ReactNode } from "react";

/** 로그인 · 가입 화면의 가운데 상자 */
export function AuthCard({ title, children, footer }: { title: string; children: ReactNode; footer?: ReactNode }) {
  return (
    <div className="flex flex-1 flex-col justify-center bg-concrete px-4 py-12">
      <div className="mx-auto flex w-full max-w-sm flex-col gap-6 border-t-4 border-brand bg-white p-6 sm:p-8">
        <h1 className="text-2xl font-bold">{title}</h1>
        {children}
        {footer && <div className="text-sm text-slate-600">{footer}</div>}
      </div>
    </div>
  );
}

/** 입력칸은 칸 이름을 늘 보여준다 — 안내 글자만 있으면 입력하는 순간 무슨 칸인지 사라진다 */
export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="flex flex-col gap-1.5">
      <span className="text-sm font-semibold">{label}</span>
      {children}
      {hint && <span className="text-xs text-slate-500">{hint}</span>}
    </label>
  );
}

export const inputClass =
  "w-full rounded-lg border border-slate-300 bg-white px-3 py-3 text-base outline-none focus:border-brand focus:ring-2 focus:ring-brand-soft";

export const buttonClass =
  "w-full rounded-lg bg-brand px-4 py-3 font-semibold text-white hover:opacity-90 disabled:opacity-50";

/** Supabase 오류 문구를 화면용 한국어로 */
export function authErrorText(message: string) {
  if (/invalid login credentials/i.test(message)) return "이메일 또는 비밀번호가 맞지 않습니다";
  if (/already registered|already been registered/i.test(message)) return "이미 가입한 이메일입니다. 로그인하세요";
  if (/password should be at least/i.test(message)) return "비밀번호는 6자 이상이어야 합니다";
  if (/valid email|invalid format/i.test(message)) return "이메일 형식이 아닙니다";
  if (/rate limit|too many|security purposes/i.test(message)) return "잠시 뒤에 다시 시도하세요";
  if (/not authorized/i.test(message)) return "지금은 이 이메일로 메일을 보낼 수 없습니다. 현장 관리자에게 문의하세요";
  if (/should be different/i.test(message)) return "이전과 다른 비밀번호를 쓰세요";
  return `문제가 생겼습니다: ${message}`;
}
