import type { Metadata } from "next";
import { Planned } from "@/components/planned";

export const metadata: Metadata = { title: "QR" };

// QR 주소 /q/{code} — 폰 기본 카메라로 찍었을 때 열림 (W-05, 데이터 형식 6장)
export default function QrPage() {
  return (
    <Planned title="QR로 위치 정하기" step="9" requirements="W-04, W-05">
      <p>로그인을 거쳐 이 QR이 가리키는 공간을 현재 위치로 정하고, 사진 올리기 화면으로 이어갑니다.</p>
      <p>다른 현장 · 없는 · 떼어낸 QR이면 이유와 함께 거부합니다.</p>
    </Planned>
  );
}
