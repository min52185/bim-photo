// 공종 세 단계: 기술 › 공종 › 세부공종 (W-09, 데이터 형식 2장 work_types, 결정 D-48)
// work_types 한 줄 = 고를 수 있는 길 하나. 세부공종이 빈 줄은 공종만 고르는 줄이다
import type { SupabaseClient } from "@supabase/supabase-js";

/** 고른 값. 빈 글자는 "없음". 직접 입력한 공종은 기술 · 세부공종이 비어 있다 */
export type WorkPick = { tech: string; name: string; detail: string };
export type WorkRow = WorkPick;

export const EMPTY_WORK: WorkPick = { tech: "", name: "", detail: "" };

/** 기술이 빈 줄(예전 목록 · 직접 추가)은 "기타" 아래에 보인다 */
export const ETC_TECH = "기타";

/** 보드판 · 목록에 쓰는 이름 — "철근콘크리트공사 › 철근배근" (기술은 빼서 짧게) */
export function workLabel(w: { name: string; detail?: string | null }) {
  return w.detail ? `${w.name} › ${w.detail}` : w.name;
}

/** 기술까지 — "건축 › 철근콘크리트공사 › 철근배근" */
export function workFullLabel(w: { tech?: string | null; name: string; detail?: string | null }) {
  return [w.tech, w.name, w.detail].filter(Boolean).join(" › ");
}

/** 서버로 보낼 값: 빈 칸은 null */
export function workColumns(w: WorkPick) {
  return {
    work_tech: w.tech.trim() || null,
    work_type: w.name.trim(),
    work_detail: w.detail.trim() || null,
  };
}

export const workKey = (w: WorkPick) => [w.tech, w.name, w.detail].join("\u0001");
export const sameWork = (a: WorkPick, b: WorkPick) => workKey(a) === workKey(b);

/** 현장 공종 목록 (그 현장 구성원만 보인다) */
export async function loadWorkRows(supabase: SupabaseClient, siteId: string): Promise<WorkRow[]> {
  const { data } = await supabase
    .from("work_types")
    .select("tech, name, detail")
    .eq("site_id", siteId)
    .order("sort_order");
  return (data ?? []).map((r) => ({ tech: r.tech ?? "", name: r.name, detail: r.detail ?? "" }));
}

const uniq = (xs: string[]) => [...new Set(xs)];
const techOf = (r: WorkRow) => r.tech || ETC_TECH;

/** 기술 목록 (목록 순서 그대로) */
export const techsOf = (rows: WorkRow[]) => uniq(rows.map(techOf));

/** 그 기술의 공종 목록 */
export const namesOf = (rows: WorkRow[], tech: string) =>
  uniq(rows.filter((r) => techOf(r) === (tech || ETC_TECH)).map((r) => r.name));

/** 그 공종의 세부공종 목록. 비어 있으면 세부공종을 고르지 않는다 */
export const detailsOf = (rows: WorkRow[], tech: string, name: string) =>
  uniq(rows.filter((r) => techOf(r) === (tech || ETC_TECH) && r.name === name && r.detail).map((r) => r.detail));

/** 목록에 있는 길인가 (없으면 직접 입력으로 본다) */
export function inList(rows: WorkRow[], w: WorkPick) {
  if (!w.name) return true;
  const tech = w.tech || ETC_TECH;
  return rows.some((r) => techOf(r) === tech && r.name === w.name && (!w.detail || r.detail === w.detail));
}
