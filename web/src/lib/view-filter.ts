// 3D 보기의 볼 사진 고르기 (V-09) · 색칠 장수 (V-04, 결정 D-29)

import { inTab, type Category } from "@/lib/categories";

/** 3D 색칠에 필요한 사진 한 장의 값 — photo_list 에서 (동, Room 번호, 분류 조합, 상태, 공종)만 */
export type PhotoStat = { b: string; r: string; c: string; s: "open" | "resolved"; w: string };

export type ViewFilter = {
  cat: "" | Category; // "" = 전체
  status: "" | "open" | "resolved";
  work: string; // "" = 전체
};

export const roomKey = (building: string, room: string) => `${building}\u0000${room}`;

/** 조건에 맞는지. 분류는 사진 화면의 탭과 같은 셈법이다 — [안전] → 안전 · 시공,안전 · 안전,품질 · 시공,안전,품질 (D-33) */
export const matches = (p: PhotoStat, f: ViewFilter) =>
  (!f.cat || inTab(f.cat, p.c)) && (!f.status || p.s === f.status) && (!f.work || p.w === f.work);

/** (동, Room 번호)별 장수 */
export function countByRoom(photos: PhotoStat[], f: ViewFilter) {
  const counts = new Map<string, number>();
  for (const p of photos) if (matches(p, f)) counts.set(roomKey(p.b, p.r), (counts.get(roomKey(p.b, p.r)) ?? 0) + 1);
  return counts;
}

/** 옆 패널 사진 화면 주소 (데이터 형식 12장). 고른 조건을 처음 값으로 넘긴다 */
export function photosUrl(siteCode: string, building: string, room: string, f: ViewFilter) {
  const q = new URLSearchParams({ b: building, r: room });
  if (f.cat) q.set("cat", f.cat);
  if (f.status) q.set("status", f.status);
  if (f.work) q.set("work", f.work);
  q.set("embed", "1");
  return `/photos/${encodeURIComponent(siteCode)}?${q}`;
}
