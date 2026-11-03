"use client";

import Link from "next/link";
import { useEffect } from "react";
import { AuthCard, buttonClass } from "@/components/auth-card";

// 화면을 그리다 난 오류. 사진 화면은 Revit 패널에서도 열리므로 위쪽 줄 없이 이것만으로 알아볼 수 있게 한다
export default function Error({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <AuthCard title="문제가 생겼습니다">
      <p className="text-slate-600">
        화면을 불러오지 못했습니다. 인터넷 연결을 확인하고 다시 시도하세요. 올린 사진과 기록은 그대로 있습니다.
      </p>
      <button type="button" onClick={retry} className={buttonClass}>
        다시 시도
      </button>
      <Link href="/sites" className="text-center text-sm text-slate-600 underline">
        내 현장으로
      </Link>
    </AuthCard>
  );
}
