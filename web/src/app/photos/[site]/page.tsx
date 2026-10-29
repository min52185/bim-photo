import type { Metadata } from "next";
import { Planned } from "@/components/planned";

export const metadata: Metadata = { title: "사진 화면" };

// 주소 /photos/{현장 코드}?b={동}&r={Room 번호}&scope=space&embed=1 (데이터 형식 12장)
// Revit 패널과 3D 보기 옆 패널이 같이 띄우는 화면 (D-24)
export default function PhotosPage() {
  return (
    <Planned title="사진 화면" step="11" requirements="P-01 ~ P-07">
      <p>경로 · 범위(공간 / 호 / 층 / 동 / 현장) · 걸러 보기 · 분류 탭 · 사진 목록 · 크게 보기. `embed=1`이면 좁은 패널 모양.</p>
      <p>로그인한 그 현장 구성원만 봅니다 (D-26).</p>
    </Planned>
  );
}
