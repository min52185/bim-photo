// 3D 보기의 볼 사진 고르기 (V-09) · 색칠 장수 (V-04, 결정 D-29)

import { inTab, type Category } from "@/lib/categories";

/** 3D 색칠에 필요한 사진 한 장의 값 — photo_list 에서 (동, Room 번호, 분류 조합, 상태, 공종, 긴급)만 */
export type PhotoStat = { b: string; r: string; c: string; s: "open" | "resolved"; w: string; u: boolean };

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

/** 조치 전 긴급 사진이 있는 방. 숫자와 묶음을 빨갛게 표시한다 (D-42) */
export const urgentRooms = (photos: PhotoStat[], f: ViewFilter) =>
  new Set(photos.filter((p) => p.u && p.s === "open" && matches(p, f)).map((p) => roomKey(p.b, p.r)));

/** 조치가 끝난 것으로 보여줄 방 — 조치 완료만 볼 때 전부, 아니면 보이는 사진이 모두 조치 완료인 방 (초록, D-42) */
export function doneRooms(photos: PhotoStat[], f: ViewFilter) {
  const counted = countByRoom(photos, f);
  if (f.status === "resolved") return new Set(counted.keys());
  const open = countByRoom(photos, { ...f, status: "open" });
  return new Set([...counted.keys()].filter((k) => !open.has(k)));
}

/** 옆 패널의 사진 화면이 크게 보기를 열고 닫을 때 3D 보기에 보내는 알림. 열리면 패널을 넓힌다 (D-43) */
export const VIEWER_MESSAGE = "bimphoto:viewer";

/** 옆 패널 사진 화면 주소 (데이터 형식 12장). 고른 조건을 처음 값으로 넘긴다.
 *  조치 전은 3D의 기본값이라 넘기지 않는다 — 방을 누르면 조치 완료 사진도 함께 보인다 (D-42) */
export function photosUrl(siteCode: string, building: string, room: string, f: ViewFilter) {
  const q = new URLSearchParams({ b: building, r: room });
  if (f.cat) q.set("cat", f.cat);
  if (f.status === "resolved") q.set("status", f.status);
  if (f.work) q.set("work", f.work);
  q.set("embed", "1");
  return `/photos/${encodeURIComponent(siteCode)}?${q}`;
}
