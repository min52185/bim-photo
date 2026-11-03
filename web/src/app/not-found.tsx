import type { Metadata } from "next";
import Link from "next/link";
import { AuthCard, buttonClass } from "@/components/auth-card";

export const metadata: Metadata = { title: "찾을 수 없음" };

// 없는 주소. 다른 현장은 "볼 권한이 없는 현장"으로 따로 안내한다 (D-26)
export default function NotFound() {
  return (
    <AuthCard title="페이지를 찾을 수 없습니다">
      <p className="text-slate-600">주소가 바뀌었거나 없는 페이지입니다. QR에서 왔다면 QR을 다시 찍어 보세요.</p>
      <Link href="/sites" className={`${buttonClass} text-center`}>
        내 현장으로
      </Link>
    </AuthCard>
  );
}
