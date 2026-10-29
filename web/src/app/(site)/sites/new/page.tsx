import type { Metadata } from "next";
import { Planned } from "@/components/planned";

export const metadata: Metadata = { title: "새 현장 만들기" };

export default function NewSitePage() {
  return (
    <Planned title="새 현장 만들기" step="10" requirements="C-03">
      <p>공사명과 현장 코드를 넣으면 현장이 생기고, 만든 사람이 관리자가 됩니다. 기본 공종 목록이 함께 들어갑니다.</p>
      <p>현장 코드는 Revit 프로젝트 정보의 프로젝트 번호와 같아야 합니다. 서버 함수 `create_site` (데이터 형식 14장)</p>
    </Planned>
  );
}
