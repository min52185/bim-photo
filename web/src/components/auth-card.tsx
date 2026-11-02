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
  if (/rate limit|too many/i.test(message)) return "잠시 뒤에 다시 시도하세요";
  return `문제가 생겼습니다: ${message}`;
}
