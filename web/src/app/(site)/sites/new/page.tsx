import type { Metadata } from "next";
import { NewSiteForm } from "./new-site-form";

export const metadata: Metadata = { title: "새 현장 만들기" };

// 새 현장 만들기 (C-03). 만든 사람이 관리자가 되고 기본 공종 목록이 함께 들어간다 (서버 함수 create_site, 데이터 형식 14장)
// 로그인은 src/proxy.ts 가 확인하고, 함수도 로그인한 사람만 부를 수 있다
export default function NewSitePage() {
  return (
    <div className="mx-auto flex w-full max-w-lg flex-col gap-6 px-4 py-10">
      <div>
        <h1 className="text-2xl font-bold">새 현장 만들기</h1>
        <p className="mt-2 text-sm text-slate-600">만든 사람이 이 현장의 관리자가 됩니다. 조원은 관리 화면에서 초대합니다.</p>
      </div>
      <NewSiteForm />
    </div>
  );
}
