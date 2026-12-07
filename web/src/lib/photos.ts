import "server-only";
import type { ActionState } from "@/lib/photo-tone";
import { readAll } from "@/lib/read-all";
import type { Role } from "@/lib/roles";
import { createClient } from "@/lib/supabase/server";
import { supabaseUrl } from "@/lib/supabase/config";

// 사진 화면 (P-01 ~ P-07, 데이터 형식 12장). 모두 요청한 사람의 로그인으로 읽어 RLS가 자기 현장만 보여준다 (D-26)

export const SCOPES = ["space", "unit", "level", "building", "site"] as const;
export type Scope = (typeof SCOPES)[number];

export const SCOPE_LABEL: Record<Scope, string> = {
  space: "공간",
  unit: "호",
  level: "층",
  building: "동",
  site: "현장",
};

export type Photo = {
  id: string;
  siteId: string;
  buildingName: string;
  level: string | null;
  unit: string | null;
  roomNumber: string;
  spaceName: string;
  spaceType: string | null;
  categoryKey: string;
  workTech: string | null; // 기술 (D-48). 예전 사진 · 직접 입력한 공종은 비어 있음
  workType: string; // 공종
  workDetail: string | null; // 세부공종. 고르지 않았으면 비어 있음
  note: string | null;
  actionState: ActionState; // 일반 · 조치 필요 · 조치 완료 (D-50)
  resolvesPhotoId: string | null; // 조치 완료 사진이 고친 조치 전 사진 (D-52)
  hasFix: boolean; // 조치 전 사진에 조치 완료 사진이 이어졌는가 (D-52)
  takenAt: string;
  uploaderId: string;
  uploaderName: string;
  isUrgent: boolean; // 긴급 (D-38)
  ackedBy: string[]; // 긴급 사진을 확인한 사람
  editedAt: string | null; // 고친 적이 있으면 그 시각 (D-36)
  thumbUrl: string;
  displayUrl: string;
  originalUrl: string;
  fileName: string; // 받았을 때 파일 이름 (P-08, P-09)
};

/** 찾기 조건 (P-12, 데이터 형식 12장). 서버에서 거른다 (D-37) */
export type FindValues = { b: string; level: string; unit: string; r: string; from: string; to: string };

/** 찾기 줄의 값과 고를 수 있는 것. 앞 칸을 고르면 뒤 칸이 좁혀진다 */
export type FindState = {
  values: FindValues;
  buildings: { code: string; name: string }[];
  levels: string[];
  units: string[];
  spaces: { roomNumber: string; label: string }[];
};

export type PhotoScreen =
  | { kind: "no-site"; siteCode: string }
  | { kind: "no-building"; siteCode: string; buildingCode: string }
  | { kind: "no-space"; siteCode: string; buildingCode: string; roomNumber: string }
  | {
      kind: "ok";
      site: { id: string; code: string; name: string };
      role: Role;
      building: { code: string; name: string } | null;
      space: { roomNumber: string; name: string; level: string | null; unit: string | null } | null;
      scope: Scope;
      scopes: Scope[]; // 이 주소에서 고를 수 있는 범위 (좁은 것부터)
      find: FindState;
      photos: Photo[];
      truncated: boolean;
    };

// 한 번에 보여주는 최대 장수. 시연 규모에서는 넉넉하다
const LIMIT = 300;

const fileUrl = (path: string) => `${supabaseUrl}/storage/v1/object/public/photos/${path}`;

const stamp = new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Seoul", dateStyle: "short", timeStyle: "short" });

/** 받은 파일 이름 — 현장_공간_촬영시각_분류_번호.jpg. 같은 분에 찍은 사진도 겹치지 않게 번호를 붙인다 */
function downloadName(siteCode: string, p: { id: string; room_number: string; taken_at: string; category_key: string; original_path: string }) {
  const when = stamp.format(new Date(p.taken_at)).replace(/[-:]/g, "").replace(" ", "-");
  const extension = p.original_path.split(".").pop();
  const name = [siteCode, p.room_number, when, p.category_key.replaceAll(",", "+"), p.id.slice(0, 6)].join("_");
  return `${name.replace(/[\s/\\:*?"<>|]+/g, "-")}.${extension}`;
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const uniqSorted = (values: (string | null)[]) =>
  [...new Set(values.filter((v): v is string => Boolean(v)))].sort((a, b) => a.localeCompare(b, "ko", { numeric: true }));

type SpaceRow = { room_number: string; name: string; level: string | null; unit: string | null };

// 그 동의 공간 — 찾기 선택지용
const spacesOf = (supabase: Awaited<ReturnType<typeof createClient>>, buildingId: string) =>
  readAll<SpaceRow>((from, to) =>
    supabase
      .from("spaces")
      .select("room_number, name, level, unit")
      .eq("building_id", buildingId)
      .order("room_number")
      .range(from, to),
  );

export async function loadPhotoScreen(
  siteCode: string,
  userId: string,
  query: { b?: string; r?: string; scope?: string; level?: string; unit?: string; from?: string; to?: string },
): Promise<PhotoScreen> {
  const supabase = await createClient();
  const b = query.b?.trim() || undefined;
  const r = b ? query.r?.trim() || undefined : undefined; // Room 번호는 동이 있어야 찾을 수 있다

  const { data: site } = await supabase.from("sites").select("id, code, name").eq("code", siteCode).maybeSingle();
  if (!site) return { kind: "no-site", siteCode };

  const { data: me } = await supabase
    .from("site_members")
    .select("role")
    .eq("site_id", site.id)
    .eq("user_id", userId)
    .maybeSingle();

  const { data: buildingRows } = await supabase
    .from("buildings")
    .select("id, code, name")
    .eq("site_id", site.id)
    .order("code");
  const buildings = buildingRows ?? [];

  const building = b ? (buildings.find((x) => x.code === b) ?? null) : null;
  if (b && !building) return { kind: "no-building", siteCode, buildingCode: b };

  let space: { room_number: string; name: string; level: string | null; unit: string | null } | null = null;
  if (building && r) {
    const { data } = await supabase
      .from("spaces")
      .select("room_number, name, level, unit")
      .eq("building_id", building.id)
      .eq("room_number", r)
      .maybeSingle();
    if (!data) return { kind: "no-space", siteCode, buildingCode: building.code, roomNumber: r };
    space = data;
  }

  // 고를 수 있는 범위. 공용부(호 없음)는 "호"를 건너뛴다
  const scopes: Scope[] = [
    ...(space ? (["space"] as const) : []),
    ...(space?.unit ? (["unit"] as const) : []),
    ...(space?.level ? (["level"] as const) : []),
    ...(building ? (["building"] as const) : []),
    "site",
  ];
  const wanted = SCOPES.find((s) => s === query.scope);
  const scope: Scope = wanted && scopes.includes(wanted) ? wanted : scopes[0];

  let photos = supabase
    .from("photo_list")
    .select(
      "id, site_id, building_name, level, unit, room_number, space_name, space_type, category_key, work_tech, work_type, work_detail, note, action_state, taken_at, uploader_id, uploader_name, is_urgent, acked_by, edited_at, thumb_path, display_path, original_path, resolves_photo_id, has_fix",
    )
    .eq("site_code", site.code);
  if (scope !== "site" && building) photos = photos.eq("building_code", building.code);
  if (scope === "level" && space?.level) photos = photos.eq("level", space.level);
  if (scope === "unit" && space?.unit) photos = photos.eq("unit", space.unit);
  if (scope === "space" && space) photos = photos.eq("room_number", space.room_number);

  // 찾기 (P-12) — 공간을 고른 상태가 아니면 층 · 호로 좁히고, 기간은 언제나 함께 건다. 한국 시간 기준 (D-37)
  const level = !space ? query.level?.trim() || "" : "";
  const unit = !space ? query.unit?.trim() || "" : "";
  const from = query.from && DAY.test(query.from) ? query.from : "";
  const to = query.to && DAY.test(query.to) ? query.to : "";
  if (level) photos = photos.eq("level", level);
  if (unit) photos = photos.eq("unit", unit);
  if (from) photos = photos.gte("taken_at", `${from}T00:00:00+09:00`);
  if (to) photos = photos.lte("taken_at", `${to}T23:59:59.999+09:00`);

  const { data: rows, error } = await photos.order("taken_at", { ascending: false }).limit(LIMIT + 1);
  if (error) throw new Error(`사진을 읽지 못했습니다: ${error.message}`);

  // 동이 하나인 현장은 동을 고를 필요가 없다
  const findBuilding = building ?? (buildings.length === 1 ? buildings[0] : null);
  const all = findBuilding ? await spacesOf(supabase, findBuilding.id) : [];
  const shownLevel = scope === "site" || scope === "building" ? level : (space?.level ?? "");
  const shownUnit = scope === "unit" || scope === "space" ? (space?.unit ?? "") : unit;
  const onFloor = all.filter((s) => !shownLevel || s.level === shownLevel);
  const narrowed = onFloor.filter((s) => !shownUnit || s.unit === shownUnit);

  return {
    kind: "ok",
    site: { id: site.id, code: site.code, name: site.name },
    role: me?.role ?? "member",
    building: building && { code: building.code, name: building.name },
    space: space && { roomNumber: space.room_number, name: space.name, level: space.level, unit: space.unit },
    scope,
    scopes,
    find: {
      values: {
        b: findBuilding?.code ?? "",
        level: shownLevel,
        unit: shownUnit,
        r: scope === "space" ? (space?.room_number ?? "") : "",
        from,
        to,
      },
      buildings: buildings.map((x) => ({ code: x.code, name: x.name })),
      levels: uniqSorted(all.map((s) => s.level)),
      units: uniqSorted(onFloor.map((s) => s.unit)),
      // 층이나 호를 골라야 공간이 추려진다
      spaces:
        shownLevel || shownUnit
          ? narrowed.map((s) => ({
              roomNumber: s.room_number,
              label: `${s.unit ? `${s.unit}호 ` : ""}${s.name} (${s.room_number})`,
            }))
          : [],
    },
    truncated: (rows ?? []).length > LIMIT,
    photos: (rows ?? []).slice(0, LIMIT).map((p) => ({
      id: p.id,
      siteId: p.site_id,
      buildingName: p.building_name,
      level: p.level,
      unit: p.unit,
      roomNumber: p.room_number,
      spaceName: p.space_name,
      spaceType: p.space_type,
      categoryKey: p.category_key,
      workTech: p.work_tech,
      workType: p.work_type,
      workDetail: p.work_detail,
      note: p.note,
      actionState: p.action_state as ActionState,
      resolvesPhotoId: p.resolves_photo_id,
      hasFix: p.has_fix,
      takenAt: p.taken_at,
      uploaderId: p.uploader_id,
      uploaderName: p.uploader_name,
      isUrgent: p.is_urgent,
      ackedBy: p.acked_by ?? [],
      editedAt: p.edited_at,
      thumbUrl: fileUrl(p.thumb_path),
      displayUrl: fileUrl(p.display_path),
      originalUrl: fileUrl(p.original_path),
      fileName: downloadName(site.code, p),
    })),
  };
}
