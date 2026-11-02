"use client";

import { useRouter } from "next/navigation";
import type { FindState, FindValues } from "@/lib/photos";

/**
 * 찾기 (P-12, 결정 D-37). 동 · 층 · 호 · 공간 · 기간을 고르면 주소가 바뀌고 서버가 다시 찾는다.
 * 앞 칸을 바꾸면 뒤 칸은 비운다. 좁은 패널에서는 접어 둔다 (P-07)
 */
export function FindBar({
  siteCode,
  find,
  keep,
  open,
}: {
  siteCode: string;
  find: FindState;
  keep: Record<string, string | undefined>; // 찾기와 상관없이 이어 가는 값 (cat · status · work · embed)
  open: boolean;
}) {
  const router = useRouter();
  const { values, buildings, levels, units, spaces } = find;

  function go(next: Partial<FindValues>) {
    const merged = { ...values, ...next };
    // 공간을 고르면 층 · 호는 서버가 그 공간에서 읽는다
    const conditions = merged.r ? { ...merged, level: "", unit: "", scope: "space" } : merged;
    const query = Object.entries({ ...conditions, ...keep }).filter((e): e is [string, string] => Boolean(e[1]));
    router.push(`/photos/${encodeURIComponent(siteCode)}?${new URLSearchParams(query)}`);
  }

  // 달력 칸에 연도를 입력하는 도중의 값(0002-…)으로 찾지 않는다
  const goDate = (key: "from" | "to", value: string) => {
    if (!value || value >= "2000") go({ [key]: value });
  };

  const summary = [
    buildings.length > 1 && buildings.find((b) => b.code === values.b)?.name,
    values.level,
    values.unit && `${values.unit}호`,
    (values.from || values.to) && `${values.from || "처음"} ~ ${values.to || "지금"}`,
  ]
    .filter(Boolean)
    .join(" · ");
  const hasCondition = Boolean(
    (buildings.length > 1 && values.b) || values.level || values.unit || values.r || values.from || values.to,
  );

  const field = "min-h-11 w-full rounded-lg border border-slate-300 bg-white px-2 text-sm disabled:opacity-50";
  return (
    <details open={open} className="rounded-lg border border-slate-200">
      <summary className="flex min-h-11 cursor-pointer items-center gap-2 px-3 text-sm font-semibold">
        찾기
        {summary && <span className="truncate font-normal text-slate-600">{summary}</span>}
      </summary>
      <div className="grid grid-cols-2 gap-2 border-t border-slate-200 p-3 sm:grid-cols-3 lg:grid-cols-6">
        {buildings.length > 1 && (
          <Slot label="동">
            <select
              value={values.b}
              onChange={(e) => go({ b: e.target.value, level: "", unit: "", r: "" })}
              className={field}
            >
              <option value="">전체</option>
              {buildings.map((b) => (
                <option key={b.code} value={b.code}>
                  {b.name}
                </option>
              ))}
            </select>
          </Slot>
        )}
        <Slot label="층">
          <select
            value={values.level}
            disabled={levels.length === 0}
            onChange={(e) => go({ level: e.target.value, unit: "", r: "" })}
            className={field}
          >
            <option value="">{values.b ? "전체" : "동을 고르세요"}</option>
            {levels.map((l) => (
              <option key={l} value={l}>
                {l}
              </option>
            ))}
          </select>
        </Slot>
        <Slot label="호">
          <select
            value={values.unit}
            disabled={units.length === 0}
            onChange={(e) => go({ unit: e.target.value, r: "" })}
            className={field}
          >
            <option value="">{units.length === 0 ? "호 없음" : "전체"}</option>
            {units.map((u) => (
              <option key={u} value={u}>
                {u}호
              </option>
            ))}
          </select>
        </Slot>
        <Slot label="공간">
          <select
            value={values.r}
            disabled={spaces.length === 0}
            onChange={(e) => go({ r: e.target.value })}
            className={field}
          >
            <option value="">{spaces.length === 0 ? "층을 고르세요" : "전체"}</option>
            {spaces.map((s) => (
              <option key={s.roomNumber} value={s.roomNumber}>
                {s.label}
              </option>
            ))}
          </select>
        </Slot>
        <Slot label="시작일">
          <input
            type="date"
            value={values.from}
            max={values.to || undefined}
            onChange={(e) => goDate("from", e.target.value)}
            className={field}
          />
        </Slot>
        <Slot label="종료일">
          <input
            type="date"
            value={values.to}
            min={values.from || undefined}
            onChange={(e) => goDate("to", e.target.value)}
            className={field}
          />
        </Slot>
        {hasCondition && (
          <button
            type="button"
            onClick={() => go({ b: buildings.length > 1 ? "" : values.b, level: "", unit: "", r: "", from: "", to: "" })}
            className="col-span-full min-h-11 justify-self-start rounded-lg border border-slate-300 px-3 text-sm hover:bg-slate-50"
          >
            조건 지우기
          </button>
        )}
      </div>
    </details>
  );
}

function Slot({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="flex min-w-0 flex-col gap-1">
      <span className="text-xs font-semibold text-slate-600">{label}</span>
      {children}
    </label>
  );
}
