// 3D 보기의 볼 사진 고르기 (V-09) · 색칠 장수 (V-04, 결정 D-29, D-50)

import { inTab, type Category } from "@/lib/categories";
import { toneOf, worstTone, type ActionState, type Tone } from "@/lib/photo-tone";

/** 3D 색칠에 필요한 사진 한 장의 값 — photo_list 에서 (동, Room 번호, 분류 조합, 조치 상태, 공종, 긴급, 조치 완료 사진이 이어졌는가)만 */
export type PhotoStat = { b: string; r: string; c: string; a: ActionState; w: string; u: boolean; f: boolean };

export type ViewFilter = {
  cat: "" | Category; // "" = 전체
  state: "" | ActionState; // "" = 전체
  work: string; // "" = 전체
};

export const roomKey = (building: string, room: string) => `${building}\u0000${room}`;

/** 조건에 맞는지. 분류는 사진 화면의 탭과 같은 셈법이다 — [안전] → 안전 · 시공,안전 · 안전,품질 · 시공,안전,품질 (D-33).
 *  조치 필요를 고르면 조치 완료 사진이 이어진(이미 고친) 조치 전 사진은 빠진다 — 남은 조치만 센다 (D-52) */
export const matches = (p: PhotoStat, f: ViewFilter) =>
  (!f.cat || inTab(f.cat, p.c)) &&
  (!f.state || (p.a === f.state && !(f.state === "needed" && p.f))) &&
  (!f.work || p.w === f.work);

/** (동, Room 번호)별 장수 */
export function countByRoom(photos: PhotoStat[], f: ViewFilter) {
  const counts = new Map<string, number>();
  for (const p of photos) if (matches(p, f)) counts.set(roomKey(p.b, p.r), (counts.get(roomKey(p.b, p.r)) ?? 0) + 1);
  return counts;
}

/**
 * (동, Room 번호)별 색 — 보이는 사진 중 가장 급한 색 (D-42, D-50).
 * 조치 필요 긴급이 있으면 빨강, 조치 필요가 있으면 노랑, 조치가 끝난 것만 있으면 초록, 일반 사진뿐이면 파랑
 */
export function roomTones(photos: PhotoStat[], f: ViewFilter) {
  const tones = new Map<string, Tone>();
  for (const p of photos) {
    if (!matches(p, f)) continue;
    const key = roomKey(p.b, p.r);
    const own = toneOf(p.a, p.u, p.f);
    const tone = own === "fixed" ? "done" : own; // 이미 고친 조치 전 사진은 방 색에서는 조치 완료(초록)로 본다 (D-52)
    tones.set(key, worstTone(tones.get(key) ?? tone, tone));
  }
  return tones;
}

/** 옆 패널의 사진 화면이 크게 보기를 열고 닫을 때 3D 보기에 보내는 알림. 열리면 패널을 넓힌다 (D-43) */
export const VIEWER_MESSAGE = "bimphoto:viewer";

/** 옆 패널 사진 화면 주소 (데이터 형식 12장). 고른 조건을 처음 값으로 넘긴다.
 *  조치 필요는 3D의 기본값이라 넘기지 않는다 — 방을 누르면 다른 상태의 사진도 함께 보인다 (D-42) */
export function photosUrl(siteCode: string, building: string, room: string, f: ViewFilter) {
  const q = new URLSearchParams({ b: building, r: room });
  if (f.cat) q.set("cat", f.cat);
  if (f.state && f.state !== "needed") q.set("status", f.state);
  if (f.work) q.set("work", f.work);
  q.set("embed", "1");
  return `/photos/${encodeURIComponent(siteCode)}?${q}`;
}
