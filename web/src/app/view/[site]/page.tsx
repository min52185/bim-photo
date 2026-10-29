import type { Metadata } from "next";
import { Planned } from "@/components/planned";

export const metadata: Metadata = { title: "3D 보기" };

// 주소 /view/{현장 코드} (데이터 형식 13장). 시험판은 tools/aps/viewer-check.html
export default function ViewPage() {
  return (
    <Planned title="웹 3D 보기" step="12" requirements="V-01 ~ V-06">
      <p>현장의 모델을 Autodesk 뷰어로 열고, 층만 골라 보고, 방을 누르면 옆 패널에 사진 화면을 엽니다. 사진 있는 공간은 색칠.</p>
      <p>Autodesk 비밀키는 서버(`/api/aps/token`)에만 두고 브라우저에는 보기 전용 토큰만 줍니다.</p>
    </Planned>
  );
}
