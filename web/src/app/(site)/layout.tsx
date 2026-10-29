import type { ReactNode } from "react";
import { SiteHeader } from "@/components/site-header";

// 일반 화면 묶음 — 위쪽 줄이 있다. 괄호 폴더라 주소에는 나타나지 않는다
export default function SiteLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <SiteHeader />
      <main className="flex flex-1 flex-col">{children}</main>
    </>
  );
}
