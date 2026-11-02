import "server-only";
import type { Role } from "@/lib/roles";
import { createClient } from "@/lib/supabase/server";

export type Membership = {
  site: { id: string; code: string; name: string };
  role: Role;
};

/** 로그인한 사람이 그 현장의 구성원이면 현장과 역할. 아니면 null (다른 현장은 RLS가 숨긴다, D-26) */
export async function getMembership(userId: string, siteCode: string): Promise<Membership | null> {
  const supabase = await createClient();
  const { data: site } = await supabase.from("sites").select("id, code, name").eq("code", siteCode).maybeSingle();
  if (!site) return null;

  const { data: me } = await supabase
    .from("site_members")
    .select("role")
    .eq("site_id", site.id)
    .eq("user_id", userId)
    .maybeSingle();
  if (!me) return null;
  return { site, role: me.role };
}

/** 사람이 읽는 공간 이름 — QR 이름표 · 목록 (데이터 형식 6장). 공용부는 호 대신 층 */
export function spaceLabel(buildingName: string, s: { unit: string | null; level: string | null; name: string }) {
  return [buildingName, s.unit ? `${s.unit}호` : s.level, s.name].filter(Boolean).join(" ");
}
