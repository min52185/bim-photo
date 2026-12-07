// 3D 보기의 숫자 묶기 (V-04, 결정 D-42, D-50). 화면 위 위치만 보므로 뷰어 없이 시험할 수 있다

import { worstTone, type Tone } from "@/lib/photo-tone";

/** 방 하나의 숫자. tone 은 그 방의 색 — 긴급 > 조치 필요 > 조치 완료 > 일반 */
export type Badge = { key: string; x: number; y: number; n: number; tone: Tone; level: string };

/** 화면에 그릴 표시. 방이 하나면 낱개 숫자, 둘 이상이면 묶음. 묶음의 색은 안에서 가장 급한 색 */
export type BadgeGroup = { key: string; x: number; y: number; n: number; tone: Tone; rooms: Badge[] };

/** 이보다 가까운 숫자는 손가락으로 구분해 누를 수 없다 (px) */
export const GROUP_REACH = 44;

// 화면에 그렸을 때의 크기 (px). 묶음은 글자가 있어 낱개 숫자보다 넓다
export const GROUP_WIDTH = 84;
const BADGE_WIDTH = 28;
const LABEL_HEIGHT = 26;

const widthOf = (g: BadgeGroup) => (g.rooms.length > 1 ? GROUP_WIDTH : BADGE_WIDTH);
const overlap = (a: BadgeGroup, b: BadgeGroup) =>
  Math.abs(a.x - b.x) < (widthOf(a) + widthOf(b)) / 2 && Math.abs(a.y - b.y) < LABEL_HEIGHT;

function joined(rooms: Badge[], key: string): BadgeGroup {
  return {
    key,
    x: rooms.reduce((sum, r) => sum + r.x, 0) / rooms.length,
    y: rooms.reduce((sum, r) => sum + r.y, 0) / rooms.length,
    n: rooms.reduce((sum, r) => sum + r.n, 0),
    tone: rooms.map((r) => r.tone).reduce((a, b) => worstTone(a, b)), // 급한 방이 하나라도 섞이면 그 색
    rooms,
  };
}

/** 글자끼리 겹치는 표시를 합친다. 합치면 위치가 바뀌므로 겹침이 없어질 때까지 다시 본다 */
function mergeOverlaps(groups: BadgeGroup[]) {
  const list = [...groups];
  for (let merged = true; merged; ) {
    merged = false;
    for (let i = 0; i < list.length; i++) {
      for (let j = list.length - 1; j > i; j--) {
        if (overlap(list[i], list[j])) {
          list[i] = joined([...list[i].rooms, ...list[j].rooms], list[i].key);
          list.splice(j, 1);
          merged = true;
        }
      }
    }
  }
  return list;
}

/** 장수가 많은 숫자를 중심으로 가까운 숫자를 묶는다. 화면을 돌릴 때마다 부르므로 가까운 칸만 살핀다 */
export function groupBadges(badges: Badge[], reach = GROUP_REACH): BadgeGroup[] {
  const cell = (v: number) => Math.floor(v / reach);
  const cells = new Map<string, Badge[]>();
  for (const b of badges) {
    const key = `${cell(b.x)},${cell(b.y)}`;
    cells.set(key, [...(cells.get(key) ?? []), b]);
  }

  // 장수가 같으면 이름순 — 화면을 돌려도 중심이 흔들리지 않는다
  const order = [...badges].sort((a, b) => b.n - a.n || a.key.localeCompare(b.key));
  const used = new Set<string>();
  const groups: BadgeGroup[] = [];
  for (const seed of order) {
    if (used.has(seed.key)) continue;
    used.add(seed.key);
    const rooms = [seed];
    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        for (const other of cells.get(`${cell(seed.x) + dx},${cell(seed.y) + dy}`) ?? []) {
          if (!used.has(other.key) && Math.hypot(other.x - seed.x, other.y - seed.y) <= reach) {
            used.add(other.key);
            rooms.push(other);
          }
        }
      }
    }
    groups.push(joined(rooms, seed.key));
  }
  return mergeOverlaps(groups);
}

/** 묶음 안의 방을 층별로 모은다. 여러 층이 섞인 묶음을 눌렀을 때 고를 목록 */
export function byLevel(rooms: Badge[]) {
  const levels = new Map<string, number>();
  for (const r of rooms) levels.set(r.level, (levels.get(r.level) ?? 0) + r.n);
  return [...levels].map(([level, n]) => ({ level, n }));
}
