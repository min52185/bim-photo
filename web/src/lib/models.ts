// 3D 모델 (데이터 형식 2 · 15장, V-07). 관리자 화면과 사이트 서버(/api/models)가 같이 쓴다

export type ModelStatus = "uploading" | "translating" | "ready" | "failed";

export type ModelRow = {
  id: string;
  name: string;
  default_building_code: string;
  status: ModelStatus;
  progress: number;
  error: string | null;
  active: boolean;
  spaces_registered_at: string | null;
  created_at: string;
};

export const MODEL_COLUMNS = "id, name, default_building_code, status, progress, error, active, spaces_registered_at, created_at";

/** 무료 등급: 현장마다 하루 3번 (데이터 형식 16장, 서버 트리거가 실제로 검사) */
export const DAILY_MODEL_LIMIT = 3;

/** 한 파일 크기 상한. 큰 Revit 모델도 들어가게 넉넉히 — 변환 시간이 길어질 뿐이다 */
export const MAX_MODEL_BYTES = 2 * 1024 ** 3;

/** 이 시간이 지나도 올리는 중이면 화면을 닫았거나 연결이 끊긴 것 (서명 주소는 60분 유효) */
export const STALE_UPLOAD_MS = 90 * 60_000;

/** 올리기 전에 거를 것. 서버도 같은 검사를 다시 한다 */
export function modelFileProblem(name: string, size: number) {
  if (!/\.rvt$/i.test(name)) return "Revit 모델(.rvt) 파일만 올릴 수 있습니다";
  if (/공유\s*X/i.test(name)) return "공유가 제한된 도면(파일 이름에 \"공유X\")은 Autodesk에 올리지 않습니다";
  if (!(size > 0)) return "빈 파일입니다";
  if (size > MAX_MODEL_BYTES) return `파일이 너무 큽니다 (${(size / 1024 ** 3).toFixed(1)}GB). 2GB까지 올릴 수 있습니다`;
  return null;
}

/** 기본 동 — Room 에 현장사진_동이 비었을 때 쓴다. 애드인과 같이 프로젝트 정보의 건물 이름 (D-13) */
export function buildingCodeProblem(code: string) {
  if (!code.trim()) return "기본 동을 넣으세요 (Revit 프로젝트 정보의 건물 이름)";
  if (code.trim().length > 40) return "동은 40자까지입니다";
  return null;
}

export const STATUS_LABEL: Record<ModelStatus, string> = {
  uploading: "올리는 중",
  translating: "변환 중",
  ready: "준비됨",
  failed: "실패",
};

/** 오늘(한국 시간 0시부터) 올린 횟수 — 화면 안내용 */
export function uploadsToday(models: Pick<ModelRow, "created_at">[], now = Date.now()) {
  const kst = 9 * 3600_000;
  const midnight = Math.floor((now + kst) / 86_400_000) * 86_400_000 - kst;
  return models.filter((m) => Date.parse(m.created_at) >= midnight).length;
}
