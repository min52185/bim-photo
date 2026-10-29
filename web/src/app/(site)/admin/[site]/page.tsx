import type { Metadata } from "next";
import { Planned } from "@/components/planned";

export const metadata: Metadata = { title: "현장 관리" };

export default function AdminPage() {
  return (
    <Planned title="관리자 웹" step="10 · 12" requirements="A-01 ~ A-03, V-07">
      <p>구성원 초대(초대 링크), 모델 올리기 → 변환 → 공간 자동 등록 미리보기, 공간 목록 파일 올리기, QR 출력.</p>
      <p>그 현장 관리자만 씁니다. 권한은 서버(RLS · 함수)가 다시 확인합니다.</p>
    </Planned>
  );
}
