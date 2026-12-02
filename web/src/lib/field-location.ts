// 현장 웹의 "현재 위치" (W-04 · W-06, 데이터 형식 7장, 결정 D-10 · D-16)
// QR로 정한 위치를 이 폰(브라우저)에 저장하고 30분 동안 쓴다. 서버에는 사진을 올릴 때만 보낸다

import type { SupabaseClient } from "@supabase/supabase-js";
import { sameWork, type WorkPick } from "./work-types";

export type FieldLocation = {
  siteId: string;
  spaceId: string;
  tagId: string;
  label: string; // "101동 L3 308호 욕실" — 보드판 "위치"
  scannedAt: number; // 찍은 시각 (ms)
};

export const LOCATION_TTL_MS = 30 * 60 * 1000; // 30분이 지나면 다시 찍게 한다 (W-06)
export const LOCATION_KEY = "bimphoto.location";
export const SITE_KEY = "bimphoto.site";
const RECENT_KEY = "bimphoto.recentWork";

// 저장소가 막힌 브라우저(사생활 보호 모드 등)에서도 화면은 동작해야 한다
function read<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}
function write(key: string, value: unknown) {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // 저장 못 해도 이번 화면에서는 쓸 수 있다
  }
}

export const loadLocation = () => read<FieldLocation>(LOCATION_KEY);
export const saveLocation = (l: FieldLocation | null) => write(LOCATION_KEY, l);
export const loadSiteId = () => read<string>(SITE_KEY);
export const saveSiteId = (id: string) => write(SITE_KEY, id);

/** 최근 쓴 공종 — 바로 누를 수 있게 (W-09). 현장마다 따로. 예전에 글자로 저장한 값은 공종만 있는 값으로 읽는다 */
type StoredWork = string | WorkPick;
const toPick = (w: StoredWork): WorkPick => (typeof w === "string" ? { tech: "", name: w, detail: "" } : w);
export const loadRecentWork = (siteId: string): WorkPick[] =>
  (read<Record<string, StoredWork[]>>(RECENT_KEY)?.[siteId] ?? []).map(toPick);
export function rememberWork(siteId: string, work: WorkPick) {
  const all = read<Record<string, StoredWork[]>>(RECENT_KEY) ?? {};
  all[siteId] = [work, ...(all[siteId] ?? []).map(toPick).filter((w) => !sameWork(w, work))].slice(0, 5);
  write(RECENT_KEY, all);
}

/** QR 내용 → 코드. 주소(https://…/q/K7Q2MX9A)든 코드만이든 받는다 (데이터 형식 6장) */
export function codeFromQr(text: string) {
  const fromUrl = text.match(/\/q\/([A-Za-z0-9]{8})(?:[/?#]|$)/)?.[1];
  const raw = (fromUrl ?? text).trim().toUpperCase();
  return /^[A-HJKMNP-Z2-9]{8}$/.test(raw) ? raw : null;
}

/** 사람이 읽는 위치 — "101동 L3 308호 욕실", 공용부는 "101동 L3 3층 복도" (데이터 형식 4장) */
export function locationLabel(buildingName: string, s: { level: string | null; unit: string | null; name: string }) {
  return [buildingName, s.level, s.unit ? `${s.unit}호` : null, s.name].filter(Boolean).join(" ");
}

export type Resolved = { ok: true; location: FieldLocation; siteName: string } | { ok: false; reason: string };

/**
 * QR 코드로 위치 찾기 (W-04). 보기 권한(RLS) 때문에 다른 현장의 QR은 없는 QR과 똑같이 안 보인다
 */
export async function resolveTag(supabase: SupabaseClient, code: string): Promise<Resolved> {
  const { data: tag } = await supabase
    .from("location_tags")
    .select("id, site_id, space_id, active")
    .eq("kind", "qr")
    .eq("code", code)
    .maybeSingle();
  if (!tag) return { ok: false, reason: `내 현장의 QR이 아닙니다 (${code}). 다른 현장의 QR이거나 없는 QR입니다` };
  if (!tag.active) return { ok: false, reason: `떼어낸 QR입니다 (${code}). 관리자에게 알려주세요` };

  const { data: space } = await supabase
    .from("spaces")
    .select("name, level, unit, building_id")
    .eq("id", tag.space_id)
    .maybeSingle();
  const [{ data: building }, { data: site }] = await Promise.all([
    supabase.from("buildings").select("name").eq("id", space?.building_id ?? "").maybeSingle(),
    supabase.from("sites").select("name").eq("id", tag.site_id).maybeSingle(),
  ]);
  if (!space || !building || !site) return { ok: false, reason: "QR이 가리키는 공간을 찾지 못했습니다" };

  return {
    ok: true,
    siteName: site.name,
    location: {
      siteId: tag.site_id,
      spaceId: tag.space_id,
      tagId: tag.id,
      label: locationLabel(building.name, space),
      scannedAt: Date.now(),
    },
  };
}
