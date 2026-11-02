// 소개 화면의 예시 건물 (C-01, D-32). 평면도와 3D 건물이 같은 공간을 쓴다.
// 좌표는 평면도 기준(1칸 = 5cm)이고, 3D는 이 좌표를 그대로 세운다. 모든 내용은 예시다

export type DemoBoard = { category: string; work: string; note: string; when: string; author: string };

export type DemoRoom = {
  id: string;
  name: string;
  location: string;
  points: [number, number][]; // 방 윤곽
  label: [number, number];
  corner: [number, number]; // 사진 수를 놓는 방 모서리
  photos: number;
  board?: DemoBoard;
};

export const FLOORS = [6, 5, 4, 3, 2, 1];

type Template = Pick<DemoRoom, "name" | "points" | "label" | "corner"> & {
  id: (floor: number) => string;
  unit: (floor: number) => string; // 위치 이름에서 호 부분
};

const unitRoom = (n: number, part: string) => (floor: number) => `${floor}0${n}-${part}`;
const unitName = (n: number) => (floor: number) => `${floor}0${n}호 `;

const TEMPLATES: Template[] = [
  { id: unitRoom(1, "01"), unit: unitName(1), name: "거실", points: [[70, 70], [240, 70], [240, 200], [140, 200], [140, 140], [70, 140]], label: [172, 112], corner: [226, 84] },
  { id: unitRoom(1, "02"), unit: unitName(1), name: "욕실", points: [[70, 140], [140, 140], [140, 200], [70, 200]], label: [105, 184], corner: [127, 150] },
  { id: unitRoom(2, "01"), unit: unitName(2), name: "거실", points: [[240, 70], [420, 70], [420, 140], [350, 140], [350, 200], [240, 200]], label: [305, 112], corner: [336, 84] },
  { id: unitRoom(2, "02"), unit: unitName(2), name: "욕실", points: [[350, 140], [420, 140], [420, 200], [350, 200]], label: [385, 184], corner: [407, 150] },
  { id: unitRoom(3, "01"), unit: unitName(3), name: "거실", points: [[420, 70], [630, 70], [630, 200], [420, 200]], label: [525, 130], corner: [616, 84] },
  { id: (f) => `${f}F-복도`, unit: () => "", name: "복도", points: [[70, 200], [630, 200], [630, 250], [70, 250]], label: [350, 230], corner: [616, 225] },
  { id: (f) => `${f}F-계단실`, unit: () => "", name: "계단실", points: [[70, 250], [160, 250], [160, 390], [70, 390]], label: [115, 374], corner: [146, 376] },
  { id: (f) => `${f}F-EV`, unit: () => "", name: "승강기", points: [[160, 250], [230, 250], [230, 320], [160, 320]], label: [195, 312], corner: [219, 311] },
  { id: (f) => `${f}F-PD`, unit: () => "", name: "PD실", points: [[160, 320], [230, 320], [230, 390], [160, 390]], label: [195, 382], corner: [219, 381] },
  { id: unitRoom(4, "01"), unit: unitName(4), name: "거실", points: [[230, 250], [430, 250], [430, 390], [230, 390]], label: [330, 325], corner: [416, 264] },
  { id: unitRoom(5, "01"), unit: unitName(5), name: "거실", points: [[430, 250], [630, 250], [630, 390], [430, 390]], label: [530, 325], corner: [616, 264] },
];

// 사진이 올라온 공간. 층별로 다르게 두어 층을 바꿔 보는 재미가 있게 한다
const PHOTOS: Record<string, { photos: number; board: DemoBoard }> = {
  "301-01": { photos: 2, board: { category: "시공", work: "창호", note: "창틀 실링 마감 상태 확인", when: "2026-10-28 10:14", author: "현장 기사" } },
  "301-02": { photos: 3, board: { category: "품질", work: "방수", note: "담수 시험 48시간, 누수 없음", when: "2026-10-29 14:32", author: "품질 담당" } },
  "302-02": { photos: 1, board: { category: "시공", work: "타일", note: "벽 타일 줄눈 시공 전 확인", when: "2026-10-27 16:05", author: "현장 기사" } },
  "3F-복도": { photos: 4, board: { category: "안전", work: "가설", note: "안전난간 높이 부족, 조치 요청", when: "2026-10-29 09:21", author: "안전 관리자" } },
  "3F-PD": { photos: 1, board: { category: "품질", work: "설비", note: "배관 관통부 내화 충전 확인", when: "2026-10-28 13:40", author: "품질 담당" } },
  "305-01": { photos: 2, board: { category: "시공", work: "미장", note: "바닥 미장 평활도 확인", when: "2026-10-26 11:48", author: "현장 기사" } },
  "101-01": { photos: 5, board: { category: "시공", work: "철근", note: "기둥 배근 간격 검측 완료", when: "2026-09-12 08:40", author: "현장 기사" } },
  "1F-계단실": { photos: 2, board: { category: "안전", work: "가설", note: "계단 난간 임시 설치 확인", when: "2026-09-15 15:02", author: "안전 관리자" } },
  "103-01": { photos: 1, board: { category: "품질", work: "콘크리트", note: "슬래브 타설 전 피복 두께 확인", when: "2026-09-10 11:20", author: "품질 담당" } },
  "202-01": { photos: 3, board: { category: "시공", work: "조적", note: "세대 칸막이벽 쌓기 진행", when: "2026-10-02 13:55", author: "현장 기사" } },
  "4F-복도": { photos: 2, board: { category: "안전", work: "전기", note: "임시 분전반 접지 상태 확인", when: "2026-10-21 10:37", author: "안전 관리자" } },
  "404-01": { photos: 1, board: { category: "시공", work: "창호", note: "창틀 수평 · 수직 확인", when: "2026-10-22 09:12", author: "현장 기사" } },
  "503-01": { photos: 2, board: { category: "품질", work: "단열", note: "외벽 단열재 틈새 충전 확인", when: "2026-10-24 16:44", author: "품질 담당" } },
  "601-02": { photos: 1, board: { category: "품질", work: "방수", note: "욕실 바닥 방수 1차 도포", when: "2026-10-30 10:05", author: "품질 담당" } },
};

export function roomsOn(floor: number): DemoRoom[] {
  return TEMPLATES.map((t) => {
    const id = t.id(floor);
    const photo = PHOTOS[id];
    return {
      id,
      name: t.name,
      location: `101동 ${floor}층 ${t.unit(floor)}${t.name}`,
      points: t.points,
      label: t.label,
      corner: t.corner,
      photos: photo?.photos ?? 0,
      board: photo?.board,
    };
  });
}

// 좁은 복도보다 네모난 방이 3D에서 잘 보인다
const shortSide = (room: DemoRoom) => {
  const xs = room.points.map((p) => p[0]);
  const ys = room.points.map((p) => p[1]);
  return Math.min(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));
};

/** 층을 바꿨을 때 처음 보여줄 방 — 사진이 있는 방 중 3D에서 가장 잘 보이는 넓은 방 */
export function firstRoomOn(floor: number) {
  const rooms = roomsOn(floor);
  const withPhotos = rooms.filter((r) => r.photos > 0);
  return [...(withPhotos.length > 0 ? withPhotos : rooms)].sort((a, b) => shortSide(b) - shortSide(a))[0];
}
