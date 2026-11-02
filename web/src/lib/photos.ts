import "server-only";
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
  buildingName: string;
  level: string | null;
  unit: string | null;
  roomNumber: string;
  spaceName: string;
  spaceType: string | null;
  categoryKey: string;
  workType: string;
  note: string | null;
  status: "open" | "resolved";
  takenAt: string;
  uploaderName: string;
  thumbUrl: string;
  displayUrl: string;
  originalUrl: string;
  fileName: string; // 받았을 때 파일 이름 (P-08, P-09)
};

export type PhotoScreen =
  | { kind: "no-site"; siteCode: string }
  | { kind: "no-building"; siteCode: string; buildingCode: string }
  | { kind: "no-space"; siteCode: string; buildingCode: string; roomNumber: string }
  | {
      kind: "ok";
      site: { code: string; name: string };
      building: { code: string; name: string } | null;
      space: { roomNumber: string; name: string; level: string | null; unit: string | null } | null;
      scope: Scope;
      scopes: Scope[]; // 이 주소에서 고를 수 있는 범위 (좁은 것부터)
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

export async function loadPhotoScreen(
  siteCode: string,
  query: { b?: string; r?: string; scope?: string },
): Promise<PhotoScreen> {
  const supabase = await createClient();
  const b = query.b?.trim() || undefined;
  const r = b ? query.r?.trim() || undefined : undefined; // Room 번호는 동이 있어야 찾을 수 있다

  const { data: site } = await supabase.from("sites").select("id, code, name").eq("code", siteCode).maybeSingle();
  if (!site) return { kind: "no-site", siteCode };

  let building: { id: string; code: string; name: string } | null = null;
  if (b) {
    const { data } = await supabase
      .from("buildings")
      .select("id, code, name")
      .eq("site_id", site.id)
      .eq("code", b)
      .maybeSingle();
    if (!data) return { kind: "no-building", siteCode, buildingCode: b };
    building = data;
  }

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
      "id, building_name, level, unit, room_number, space_name, space_type, category_key, work_type, note, status, taken_at, uploader_name, thumb_path, display_path, original_path",
    )
    .eq("site_code", site.code);
  if (scope !== "site" && building) photos = photos.eq("building_code", building.code);
  if (scope === "level" && space?.level) photos = photos.eq("level", space.level);
  if (scope === "unit" && space?.unit) photos = photos.eq("unit", space.unit);
  if (scope === "space" && space) photos = photos.eq("room_number", space.room_number);

  const { data: rows, error } = await photos.order("taken_at", { ascending: false }).limit(LIMIT + 1);
  if (error) throw new Error(`사진을 읽지 못했습니다: ${error.message}`);

  return {
    kind: "ok",
    site: { code: site.code, name: site.name },
    building: building && { code: building.code, name: building.name },
    space: space && { roomNumber: space.room_number, name: space.name, level: space.level, unit: space.unit },
    scope,
    scopes,
    truncated: (rows ?? []).length > LIMIT,
    photos: (rows ?? []).slice(0, LIMIT).map((p) => ({
      id: p.id,
      buildingName: p.building_name,
      level: p.level,
      unit: p.unit,
      roomNumber: p.room_number,
      spaceName: p.space_name,
      spaceType: p.space_type,
      categoryKey: p.category_key,
      workType: p.work_type,
      note: p.note,
      status: p.status,
      takenAt: p.taken_at,
      uploaderName: p.uploader_name,
      thumbUrl: fileUrl(p.thumb_path),
      displayUrl: fileUrl(p.display_path),
      originalUrl: fileUrl(p.original_path),
      fileName: downloadName(site.code, p),
    })),
  };
}
