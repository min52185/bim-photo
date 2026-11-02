// 공간 목록 (데이터 형식 11장). 애드인 내보내기 파일과 12단계의 자동 공간 등록이 같이 쓴다 (결정 D-28).
// 거르는 규칙은 애드인 revit-addin/BimPhoto/SpaceExport.cs 와 같아야 한다 — 바꿀 땐 데이터 형식 11장부터

export const SPACE_FILE_FORMAT = "bim-photo/spaces@1";

export type SpaceRow = {
  building_code: string;
  building_name?: string;
  room_number: string;
  name: string;
  level?: string;
  unit?: string;
  space_type?: string;
  area_m2?: number;
  revit_unique_id?: string;
};

export type PreparedSpaces = {
  rows: SpaceRow[];
  noArea: string[];
  noBuilding: string[];
  noNumberOrName: string[];
  duplicates: string[];
  duplicateRooms: number; // 겹쳐서 뺀 Room 수. duplicates 는 번호마다 한 줄이라 다르다
  byBuilding: { code: string; count: number; withUnit: number }[];
  noType: number;
};

const text = (v: unknown) => (typeof v === "string" ? v.trim() : typeof v === "number" ? String(v) : "");

/** 서버 함수 register_spaces 가 거부할 줄을 미리 빼고, 미리보기에 쓸 숫자를 센다 */
export function prepareSpaces(input: unknown[], defaultBuilding = ""): PreparedSpaces {
  const noArea: string[] = [];
  const noBuilding: string[] = [];
  const noNumberOrName: string[] = [];
  const candidates: SpaceRow[] = [];

  for (const raw of input) {
    const r = (raw ?? {}) as Record<string, unknown>;
    const row: SpaceRow = {
      building_code: text(r.building_code) || defaultBuilding,
      room_number: text(r.room_number),
      name: text(r.name),
      level: text(r.level),
      unit: text(r.unit),
      space_type: text(r.space_type),
      revit_unique_id: text(r.revit_unique_id),
      ...(text(r.building_name) && { building_name: text(r.building_name) }),
      ...(typeof r.area_m2 === "number" && r.area_m2 > 0 && { area_m2: r.area_m2 }),
    };
    const label = `${row.room_number} ${row.name}`.trim() || "(빈 줄)";
    // 배치되지 않았거나 면적이 0인 Room — 애드인은 파일에 넣지 않고, 모델에서 읽으면 면적 0으로 나온다
    if (typeof r.area_m2 === "number" && !(r.area_m2 > 0)) noArea.push(label);
    else if (!row.building_code) noBuilding.push(label);
    else if (!row.room_number || !row.name) noNumberOrName.push(label);
    else candidates.push(row);
  }

  // 같은 동에 같은 Room 번호가 있으면 서버가 파일 전체를 거부하므로 둘 다 뺀다
  const count = new Map<string, number>();
  for (const c of candidates) count.set(`${c.building_code}\u0000${c.room_number}`, (count.get(`${c.building_code}\u0000${c.room_number}`) ?? 0) + 1);
  const duplicates = [...count]
    .filter(([, n]) => n > 1)
    .map(([k, n]) => {
      const [b, r] = k.split("\u0000");
      return `${b}동 ${r} (${n}개)`;
    });
  const rows = candidates.filter((c) => count.get(`${c.building_code}\u0000${c.room_number}`) === 1);

  const buildings = new Map<string, { count: number; withUnit: number }>();
  for (const r of rows) {
    const b = buildings.get(r.building_code) ?? { count: 0, withUnit: 0 };
    b.count++;
    if (r.unit) b.withUnit++;
    buildings.set(r.building_code, b);
  }

  return {
    rows,
    noArea,
    noBuilding,
    noNumberOrName,
    duplicates,
    duplicateRooms: candidates.length - rows.length,
    byBuilding: [...buildings].map(([code, b]) => ({ code, ...b })).sort((a, b) => a.code.localeCompare(b.code)),
    noType: rows.filter((r) => !r.space_type).length,
  };
}

/** 애드인 내보내기 파일(.json) 읽기. 형식이 다르면 이유를 돌려준다 */
export function parseSpaceFile(json: string, siteCode: string): { spaces: unknown[]; model: string } | { error: string } {
  let file: Record<string, unknown>;
  try {
    file = JSON.parse(json.replace(/^﻿/, ""));
  } catch {
    return { error: "JSON 파일이 아닙니다. 애드인의 [공간 목록 내보내기]로 만든 파일을 올리세요" };
  }
  if (file.format !== SPACE_FILE_FORMAT) return { error: `형식이 다릅니다 (${String(file.format)}). ${SPACE_FILE_FORMAT} 파일이어야 합니다` };
  if (text(file.site_code).toUpperCase() !== siteCode.toUpperCase())
    return { error: `다른 현장의 파일입니다. 파일은 ${text(file.site_code) || "(현장 코드 없음)"}, 이 현장은 ${siteCode}입니다. Revit 프로젝트 번호를 확인하세요` };
  if (!Array.isArray(file.spaces) || file.spaces.length === 0) return { error: "공간 목록이 비어 있습니다" };
  return { spaces: file.spaces, model: text(file.model) };
}
