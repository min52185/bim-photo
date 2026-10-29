import type { Metadata } from "next";
import { Planned } from "@/components/planned";

export const metadata: Metadata = { title: "사진 올리기" };

export default function FieldPage() {
  return (
    <Planned title="현장 웹 — 사진 올리기" step="9" requirements="W-01 ~ W-16">
      <p>소속 현장 자동 결정 → 화면 안에서 QR 찍기 → 위치 표시 · 30분 유지 → 촬영 → 분류 · 공종 · 메모 → 보드판 → 3종 업로드.</p>
      <p>폰(안드로이드 크롬 · 아이폰 사파리)에서 씁니다. 카메라는 HTTPS에서만 동작합니다.</p>
    </Planned>
  );
}
