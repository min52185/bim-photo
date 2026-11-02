// 현장 구성원의 역할 (데이터 형식 2 · 10장, 결정 D-35). 실제 제한은 서버 권한(RLS)이 하고, 화면은 그에 맞춰 보여준다

import { SINGLE_CATEGORIES, type Category } from "@/lib/categories";

export type Role = "admin" | "member" | "supervisor";

export const ROLE_LABEL: Record<Role, string> = { admin: "관리자", member: "작성자", supervisor: "감리" };

/** 그 역할이 고르고 볼 수 있는 분류. 감리 회원은 감리 사진만 올리고 본다 */
export const categoriesFor = (role: Role): readonly Category[] =>
  role === "supervisor" ? ["감리"] : SINGLE_CATEGORIES;
