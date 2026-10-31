/* eslint-disable @typescript-eslint/no-explicit-any -- Autodesk 뷰어는 전역 스크립트(Autodesk · THREE)라 타입이 없다 */

// 브라우저의 Autodesk 뷰어 — 3D 보기(V-01)와 공간 자동 등록(A-01)이 같이 쓴다 (데이터 형식 13 · 15장)
// 비밀키는 서버에만. 브라우저는 로그인한 상태로 보기 전용 토큰만 받는다 (V-06)

const VIEWER = "https://developer.api.autodesk.com/modelderivative/v2/viewers/7.*";

/** OST_Rooms — 카테고리 이름은 언어마다 달라 번호로 찾는다 */
export const ROOM_CATEGORY_ID = "-2000160";

declare global {
  interface Window {
    Autodesk?: any;
    THREE?: any;
  }
}

// 뷰어 스크립트는 한 번만 불러오고 한 번만 초기화한다 (개발 모드에서 화면이 두 번 그려져도)
let ready: Promise<void> | null = null;
export function viewerReady() {
  ready ??= new Promise<void>((resolve, reject) => {
    const css = document.createElement("link");
    css.rel = "stylesheet";
    css.href = `${VIEWER}/style.min.css`;
    document.head.appendChild(css);
    const js = document.createElement("script");
    js.src = `${VIEWER}/viewer3D.min.js`;
    js.onerror = () => {
      ready = null;
      reject(new Error("Autodesk 뷰어를 불러오지 못했습니다. 인터넷 연결을 확인하세요"));
    };
    js.onload = () =>
      window.Autodesk.Viewing.Initializer(
        {
          env: "AutodeskProduction2",
          api: "streamingV2",
          getAccessToken: (done: (token: string, expires: number) => void) =>
            fetch("/api/aps/token")
              .then((r) => r.json())
              .then((t) => done(t.access_token, t.expires_in)),
        },
        () => resolve(),
      );
    document.head.appendChild(js);
  });
  return ready;
}

/** master view = Revit 공정별 전체 3D. Room이 들어 있다. 보조 공정("Legends")보다 실제 공정을 고른다 */
export function masterViewOf(doc: any) {
  const views = doc.getRoot().search({ type: "geometry", role: "3d" });
  const masters = views.filter((v: any) => v.isMasterView());
  return masters.find((v: any) => !/legend/i.test(v.data.name)) ?? masters[0] ?? views[0];
}

/** 뷰어 속성 하나. 한국어 · 영어 Revit 이름을 같이 받고, 숨은 참조 속성(__internalref__)은 건너뛴다 */
export function propOf(item: any, ...names: string[]) {
  return item.properties.find(
    (p: any) => p.displayCategory !== "__internalref__" && (names.includes(p.displayName) || names.includes(p.attributeName)),
  );
}

// 면적 단위 → ㎡ (Snowdon 은 squareFeet 로 나옴, 2026-10-30 확인)
const TO_M2: Record<string, number> = {
  squareMeters: 1,
  squareFeet: 0.09290304,
  squareInches: 0.00064516,
  squareCentimeters: 1e-4,
  squareMillimeters: 1e-6,
};

function areaM2(prop: any): number | undefined {
  const value = Number(prop?.displayValue);
  if (!Number.isFinite(value)) return undefined;
  const unit = /unit:(\w+)/.exec(String(prop?.units ?? ""))?.[1] ?? "";
  const factor = TO_M2[unit];
  return factor === undefined ? undefined : Math.round(value * factor * 100) / 100;
}

/**
 * 모델의 Room 을 공간 목록 파일(데이터 형식 11장)의 spaces 모양으로 읽는다.
 * 동이 빈 Room 은 building_code 가 빈 문자열 — 기본 동은 prepareSpaces 가 채운다.
 * 층은 `구속조건 › 레벨`의 이름, 고유 ID 는 externalId(= Revit UniqueId). 애드인 내보내기와 같은 값 (2026-10-30 확인)
 */
export function readModelRooms(viewer: any): Promise<Record<string, unknown>[]> {
  return new Promise((resolve, reject) =>
    viewer.search(
      ROOM_CATEGORY_ID,
      (ids: number[]) =>
        viewer.model.getBulkProperties(
          ids,
          {
            propFilter: [
              "CategoryId", "번호", "Number", "이름", "Name", "레벨", "Level", "면적", "Area",
              "현장사진_동", "현장사진_호", "현장사진_공간종류", "externalId",
            ],
          },
          (list: any[]) =>
            resolve(
              list
                .filter((item) => String(propOf(item, "CategoryId")?.displayValue) === ROOM_CATEGORY_ID)
                .map((item) => {
                  const text = (...names: string[]) => String(propOf(item, ...names)?.displayValue ?? "").trim();
                  return {
                    building_code: text("현장사진_동"),
                    room_number: text("번호", "Number"),
                    name: text("이름", "Name"),
                    level: text("레벨", "Level"),
                    unit: text("현장사진_호"),
                    space_type: text("현장사진_공간종류"),
                    area_m2: areaM2(propOf(item, "면적", "Area")),
                    revit_unique_id: item.externalId ?? "",
                  };
                }),
            ),
          () => reject(new Error("방(Room) 정보를 읽지 못했습니다")),
        ),
      () => reject(new Error("방(Room)을 찾지 못했습니다")),
      ["CategoryId"],
      { searchHidden: true },
    ),
  );
}
