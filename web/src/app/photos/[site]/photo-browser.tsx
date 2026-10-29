"use client";

import Image from "next/image";
import { useEffect, useMemo, useState } from "react";
import { inTab, mixedWith, tabsOf, toTab, type Tab } from "@/lib/categories";
import type { Photo } from "@/lib/photos";

/** 주소로 정하는 처음 값 (cat · status · work, 데이터 형식 12장). 3D 보기에서 고른 조건이 넘어온다 (D-29) */
export type Initial = { cat?: string; status?: string; work?: string };

const STATUS_LABEL = { open: "조치 전", resolved: "조치 완료" } as const;

const dateText = new Intl.DateTimeFormat("ko-KR", {
  timeZone: "Asia/Seoul",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

const uniq = (values: (string | null)[]) =>
  [...new Set(values.filter((v): v is string => Boolean(v)))].sort((a, b) => a.localeCompare(b, "ko"));

/** 걸러 보기 (P-03) · 분류 탭 (P-04) · 사진 목록 (P-05) · 크게 보기 (P-06). 범위는 주소로 바꾼다 */
export function PhotoBrowser({
  photos,
  showSpace,
  initial = {},
}: {
  photos: Photo[];
  showSpace: boolean;
  initial?: Initial;
}) {
  const spaceTypes = useMemo(() => uniq(photos.map((p) => p.spaceType)), [photos]);
  const workTypes = useMemo(() => uniq(photos.map((p) => p.workType)), [photos]);

  const [spaceType, setSpaceType] = useState("");
  // 그 범위에 없는 공종 · 맞지 않는 상태는 무시하고 전체로
  const [workType, setWorkType] = useState(initial.work && workTypes.includes(initial.work) ? initial.work : "");
  const [status, setStatus] = useState(initial.status === "open" || initial.status === "resolved" ? initial.status : "");
  const [tab, setTab] = useState<Tab>(toTab(initial.cat));
  const [opened, setOpened] = useState<Photo | null>(null);

  // 걸러 본 뒤에 탭을 센다 — 탭 숫자의 합은 항상 걸러 본 전체와 같다 (D-19)
  const filtered = photos.filter(
    (p) =>
      (!spaceType || p.spaceType === spaceType) &&
      (!workType || p.workType === workType) &&
      (!status || p.status === status),
  );
  const tabs = tabsOf(filtered.map((p) => p.categoryKey));
  // 걸러 보다가 고른 조합 탭이 사라지면 전체로
  const active: Tab = tabs.some((t) => t.tab === tab) ? tab : "전체";
  const shown = filtered.filter((p) => inTab(active, p.categoryKey));
  const mixed = filtered.filter((p) => mixedWith(active, p.categoryKey));

  if (photos.length === 0) {
    return <p className="rounded-xl bg-slate-50 p-6 text-center text-sm text-slate-500">이 범위에는 아직 사진이 없습니다</p>;
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap gap-2 text-sm">
        {showSpace && spaceTypes.length > 1 && (
          <Filter label="공간 종류" value={spaceType} onChange={setSpaceType} options={spaceTypes} />
        )}
        <Filter label="공종" value={workType} onChange={setWorkType} options={workTypes} />
        <Filter
          label="상태"
          value={status}
          onChange={setStatus}
          options={["open", "resolved"]}
          labelOf={(v) => STATUS_LABEL[v as keyof typeof STATUS_LABEL]}
        />
      </div>

      <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="분류">
        {tabs.map(({ tab: t, count }) => (
          <button
            key={t}
            type="button"
            role="tab"
            aria-selected={t === active}
            onClick={() => setTab(t)}
            className={`rounded-lg border px-2.5 py-1 text-sm ${
              t === active ? "border-slate-900 bg-slate-900 text-white" : "border-slate-300 hover:bg-slate-50"
            }`}
          >
            {t} <span className="tabular-nums opacity-70">{count}</span>
          </button>
        ))}
      </div>

      <Photos photos={shown} bySpace={showSpace} onOpen={setOpened} empty={`${active}만 있는 사진은 없습니다`} />

      {mixed.length > 0 && (
        <details className="rounded-xl border border-slate-200 p-3">
          <summary className="cursor-pointer text-sm text-slate-600">
            다른 분류와 함께 있는 {active} 사진 ({mixed.length})
          </summary>
          <div className="mt-3">
            <Photos photos={mixed} bySpace={showSpace} onOpen={setOpened} empty="" />
          </div>
        </details>
      )}

      {opened && <Viewer photo={opened} onClose={() => setOpened(null)} />}
    </div>
  );
}

function Filter({
  label,
  value,
  onChange,
  options,
  labelOf = (v) => v,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  options: string[];
  labelOf?: (v: string) => string;
}) {
  return (
    <label className="flex items-center gap-1.5">
      <span className="text-slate-500">{label}</span>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="rounded-lg border border-slate-300 bg-white px-2 py-1"
      >
        <option value="">전체</option>
        {options.map((o) => (
          <option key={o} value={o}>
            {labelOf(o)}
          </option>
        ))}
      </select>
    </label>
  );
}

function spaceLabel(p: Photo) {
  return [p.level, p.unit && `${p.unit}호`, p.spaceName].filter(Boolean).join(" ");
}

/**
 * 범위가 공간보다 넓으면(호 · 층 · 동 · 현장) 공간별로 묶는다. 사진은 이미 최신순이라
 * 처음 나온 순서대로 묶으면 가장 최근 사진이 있는 공간이 위, 묶음 안도 최신순이 된다
 */
function Photos({
  photos,
  bySpace,
  onOpen,
  empty,
}: {
  photos: Photo[];
  bySpace: boolean;
  onOpen: (p: Photo) => void;
  empty: string;
}) {
  if (!bySpace || photos.length === 0) return <PhotoGrid photos={photos} showSpace={bySpace} onOpen={onOpen} empty={empty} />;

  const groups = new Map<string, Photo[]>();
  for (const p of photos) {
    const key = `${p.buildingName}\u0000${p.roomNumber}`;
    groups.set(key, [...(groups.get(key) ?? []), p]);
  }
  // 여러 동이 섞일 때(현장 범위)만 동 이름을 붙인다
  const manyBuildings = new Set(photos.map((p) => p.buildingName)).size > 1;

  return (
    <div className="flex flex-col gap-5">
      {[...groups.values()].map((list) => {
        const first = list[0];
        return (
          <section key={`${first.buildingName}-${first.roomNumber}`} className="flex flex-col gap-2">
            <h3 className="flex items-baseline gap-2 border-b border-slate-200 pb-1 text-sm font-semibold">
              {manyBuildings && `${first.buildingName} `}
              {spaceLabel(first)}
              <span className="font-normal text-slate-500">{list.length}장</span>
            </h3>
            <PhotoGrid photos={list} showSpace={false} onOpen={onOpen} empty="" />
          </section>
        );
      })}
    </div>
  );
}

/** 최신순 썸네일 (P-05). 좁은 패널(약 350px)에서는 두 줄 (P-07) */
function PhotoGrid({
  photos,
  showSpace,
  onOpen,
  empty,
}: {
  photos: Photo[];
  showSpace: boolean;
  onOpen: (p: Photo) => void;
  empty: string;
}) {
  if (photos.length === 0) return empty ? <p className="text-sm text-slate-500">{empty}</p> : null;
  return (
    <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
      {photos.map((p) => (
        <li key={p.id}>
          <button type="button" onClick={() => onOpen(p)} className="flex w-full flex-col gap-1.5 text-left">
            <span className="relative block aspect-square overflow-hidden rounded-lg bg-slate-100">
              <Image src={p.thumbUrl} alt={`${p.workType} ${p.note ?? ""}`} fill unoptimized sizes="200px" className="object-cover" />
              {p.status === "resolved" && (
                <span className="absolute right-1 top-1 rounded bg-emerald-600 px-1.5 py-0.5 text-[11px] text-white">조치 완료</span>
              )}
            </span>
            <span className="flex flex-wrap gap-1">
              {p.categoryKey.split(",").map((c) => (
                <span key={c} className="rounded bg-brand-soft px-1.5 text-[11px] font-semibold text-brand">
                  {c}
                </span>
              ))}
              <span className="text-[11px] text-slate-500">{p.workType}</span>
            </span>
            {showSpace && <span className="truncate text-xs font-medium">{spaceLabel(p)}</span>}
            {p.note && <span className="line-clamp-2 text-xs text-slate-700">{p.note}</span>}
            <span className="text-[11px] text-slate-500">
              {dateText.format(new Date(p.takenAt))} · {p.uploaderName}
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}

/** 크게 보기 (P-06). 표시용 사진(긴 변 1920px, 보드판 합성) */
function Viewer({ photo, onClose }: { photo: Photo; onClose: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 flex flex-col bg-black/90 p-3" onClick={onClose}>
      <div className="flex items-start justify-between gap-3 text-sm text-white">
        <div className="flex flex-col gap-0.5">
          <span className="font-semibold">
            {photo.categoryKey} · {photo.workType} · {STATUS_LABEL[photo.status]}
          </span>
          <span className="text-white/80">
            {photo.buildingName} {spaceLabel(photo)} · {dateText.format(new Date(photo.takenAt))} · {photo.uploaderName}
          </span>
          {photo.note && <span>{photo.note}</span>}
        </div>
        <button type="button" onClick={onClose} className="rounded border border-white/40 px-2 py-1">
          닫기
        </button>
      </div>
      <div className="relative mt-3 flex-1">
        <Image src={photo.displayUrl} alt={photo.note ?? photo.workType} fill unoptimized sizes="100vw" className="object-contain" />
      </div>
    </div>
  );
}
