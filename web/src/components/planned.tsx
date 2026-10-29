import Link from "next/link";
import type { ReactNode } from "react";

/** 아직 만들지 않은 화면 자리. 몇 단계에서 무엇을 만드는지 보여준다 (docs/roadmap.md) */
export function Planned({
  title,
  step,
  requirements,
  children,
}: {
  title: string;
  step: string;
  requirements: string;
  children: ReactNode;
}) {
  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-4 px-4 py-10">
      <p className="text-sm font-semibold text-brand">
        {step}단계에서 만듭니다 · {requirements}
      </p>
      <h1 className="text-2xl font-bold">{title}</h1>
      <div className="flex flex-col gap-2 text-slate-600">{children}</div>
      <Link href="/sites" className="text-sm text-slate-500 underline">
        내 현장으로
      </Link>
    </div>
  );
}
