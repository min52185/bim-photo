// Revit 방 일람표 CSV(rooms.csv) → rooms.sql 변환
// 실행: node supabase/seed/csv_to_sql.mjs
// rooms.csv 를 새로 내보냈으면 이 스크립트를 다시 돌리세요. rooms.sql 은 직접 고치지 않습니다.

import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const SRC = join(here, "rooms.csv");
const OUT = join(here, "rooms.sql");
const SQFT_TO_M2 = 0.092903;

// 따옴표 · 쉼표 · "" 이스케이프를 처리하는 최소 CSV 파서
function parseCsv(text) {
  const rows = [];
  let row = [], field = "", quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { field += '"'; i++; }
      else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") { row.push(field); field = ""; }
    else if (c === "\n") { row.push(field); rows.push(row); row = []; field = ""; }
    else if (c !== "\r") field += c;
  }
  if (field !== "" || row.length) { row.push(field); rows.push(row); }
  return rows;
}

// "62 SF" → 5.76 ㎡ / "5.8 m²" → 5.8
function toM2(raw) {
  const m = String(raw).trim().match(/^([\d.,]+)\s*(SF|ft²|m²|m2)?$/i);
  if (!m) return null;
  const n = Number(m[1].replace(/,/g, ""));
  const unit = (m[2] || "SF").toLowerCase();
  const m2 = unit === "sf" || unit === "ft²" ? n * SQFT_TO_M2 : n;
  return Math.round(m2 * 100) / 100;
}

const sql = (v) => (v === null || v === "" ? "null" : `'${String(v).replace(/'/g, "''")}'`);

const rows = parseCsv(readFileSync(SRC, "utf8").replace(/^\uFEFF/, ""));
const headerIdx = rows.findIndex((r) => ["번호", "Number"].includes((r[0] || "").trim()));
if (headerIdx < 0) throw new Error("헤더 줄(번호 / Number)을 찾지 못했습니다");

const rooms = [];
const seen = new Set();
for (const r of rows.slice(headerIdx + 1)) {
  const number = (r[0] || "").trim();
  if (!number) continue;                                   // 빈 줄
  if (seen.has(number)) throw new Error(`방 번호 중복: ${number}`);
  seen.add(number);
  rooms.push({ number, name: (r[1] || "").trim(), level: (r[2] || "").trim(), area: toM2(r[3] || "") });
}

const values = rooms
  .map((x) => `  (${sql(x.number)}, ${sql(x.name)}, ${sql(x.level)}, ${x.area ?? "null"})`)
  .join(",\n");

writeFileSync(
  OUT,
  `-- 자동 생성 파일 — 직접 고치지 마세요
-- 원본: supabase/seed/rooms.csv (Revit 방 일람표)  /  생성: node supabase/seed/csv_to_sql.mjs
-- 방 ${rooms.length}개. 면적은 SF × ${SQFT_TO_M2} 로 ㎡ 변환
-- 여러 번 실행해도 안전합니다 (같은 번호는 이름 · 층 · 면적만 갱신)

insert into public.rooms (room_number, name, level, area_m2) values
${values}
on conflict (room_number) do update
  set name    = excluded.name,
      level   = excluded.level,
      area_m2 = excluded.area_m2;

-- 확인: 이 결과가 Run 아래에 표시됩니다
select
  (select count(*) from public.rooms)                          as rooms_방개수,
  (select count(*) from public.photos)                         as photos_사진수,
  (select public from storage.buckets where id = 'photos')     as photos_버킷_공개,
  (select count(*) from pg_policies
     where policyname in ('rooms_read', 'photos_read', 'photos_add',
                          'photos_bucket_read', 'photos_bucket_upload')) as 정책수_5여야정상;
`,
  "utf8"
);

console.log(`rooms.sql 생성: 방 ${rooms.length}개`);
console.log(`예) ${rooms.slice(0, 3).map((x) => `${x.number} ${x.name} ${x.area}㎡`).join(" / ")}`);
