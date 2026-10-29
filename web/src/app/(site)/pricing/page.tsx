import type { Metadata } from "next";
import { Planned } from "@/components/planned";

export const metadata: Metadata = { title: "요금제" };

export default function PricingPage() {
  return (
    <Planned title="요금제" step="14" requirements="C-04">
      <p>무료 · 프로 · 기업을 표로 보여줍니다. 결제는 만들지 않고 유료 등급은 &ldquo;준비 중&rdquo;입니다 (D-25).</p>
      <p>무료 등급 한도: 한 사람 현장 3개, 현장당 모델 올리기 하루 3번, 사진 장당 20MB.</p>
    </Planned>
  );
}
