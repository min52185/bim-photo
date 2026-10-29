import type { Metadata } from "next";
import { Planned } from "@/components/planned";

export const metadata: Metadata = { title: "초대" };

// 초대 링크 /invite/{token} — 로그인 전에도 초대 내용을 보여준다 (A-03, D-27, 데이터 형식 14장)
export default function InvitePage() {
  return (
    <Planned title="현장 초대" step="10" requirements="A-03">
      <p>`get_invitation`으로 현장 이름 · 역할을 보여주고, 초대받은 이메일로 가입 또는 로그인한 뒤 `accept_invitation`으로 구성원이 됩니다.</p>
    </Planned>
  );
}
