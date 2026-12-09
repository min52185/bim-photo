"use client";

import Image from "next/image";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type MouseEvent, type PointerEvent } from "react";
import { HighlightedNote } from "@/components/highlighted-note";
import { inTab, tabsOf, toTab, type Category, type Tab } from "@/lib/categories";
import { ACTION_LABEL, ACTION_STATES, TONE_BORDER, TONE_CHIP, TONE_LABEL, toActionState, toneOf } from "@/lib/photo-tone";
import { downloadUrl, FILE_KIND_LABEL, fileOf, MAX_BATCH, saveAs, zipFiles, type FileKind } from "@/lib/photo-zip";
import type { Photo } from "@/lib/photos";
import { createClient } from "@/lib/supabase/client";
import { VIEWER_MESSAGE } from "@/lib/view-filter";
import { workFullLabel, workLabel } from "@/lib/work-types";
import { PhotoActions, type Me } from "./photo-actions";

/** 주소로 정하는 처음 값 (cat · status · work · photo, 데이터 형식 12장). 3D 보기에서 고른 조건이 넘어온다 (D-29). status 는 none · needed · done (예전 open · resolved 도 받는다) */
export type Initial = { cat?: string; status?: string; work?: string; photo?: string };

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

/** 걸러 보기 (P-03) · 분류 탭 (P-04) · 사진 목록 (P-05) · 크게 보기 (P-06) · 여러 장 받기 (P-09, P-13). 범위는 주소로 바꾼다 */
export function PhotoBrowser({
  photos,
  showSpace,
  initial = {},
  zipName,
  categories,
  me,
  siteName,
  embedded = false,
}: {
  photos: Photo[];
  showSpace: boolean;
  initial?: Initial;
  zipName: string;
  categories: readonly Category[];
  me: Me;
  siteName: string;
  embedded?: boolean; // Revit 패널 · 3D 보기 옆 패널 안 (embed=1)
}) {
  const spaceTypes = useMemo(() => uniq(photos.map((p) => p.spaceType)), [photos]);
  const workTypes = useMemo(() => uniq(photos.map((p) => p.workType)), [photos]);

  const [spaceType, setSpaceType] = useState("");
  // 그 범위에 없는 공종 · 맞지 않는 상태는 무시하고 전체로
  const [workType, setWorkType] = useState(initial.work && workTypes.includes(initial.work) ? initial.work : "");
  const [status, setStatus] = useState<string>(toActionState(initial.status));
  const [chosenTab, setTab] = useState<Tab>(toTab(initial.cat));
  // 고치면 화면이 새 값을 다시 받으므로 사진이 아니라 번호로 기억한다. 취소한 사진은 사라져 저절로 닫힌다
  const [openedId, setOpenedId] = useState(initial.photo ?? "");
  const opened = photos.find((p) => p.id === openedId);
  const [selecting, setSelecting] = useState(false);
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());

  // 걸러 본 뒤에 탭을 센다 (D-33)
  const filtered = photos.filter(
    (p) =>
      (!spaceType || p.spaceType === spaceType) &&
      (!workType || p.workType === workType) &&
      (!status || p.actionState === status),
  );
  const tabs = tabsOf(filtered.map((p) => p.categoryKey), categories);
  // 이 사람에게 없는 탭(감리 회원의 [안전] 등)이 주소로 오면 전체로
  const tab = tabs.some((t) => t.tab === chosenTab) ? chosenTab : "전체";
  const shown = filtered.filter((p) => inTab(tab, p.categoryKey));

  function toggle(p: Photo) {
    setSelected((now) => {
      const next = new Set(now);
      if (!next.delete(p.id)) next.add(p.id);
      return next;
    });
  }

  function stopSelecting() {
    setSelecting(false);
    setSelected(new Set());
  }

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
          options={[...ACTION_STATES]}
          labelOf={(v) => ACTION_LABEL[v as keyof typeof ACTION_LABEL]}
        />
      </div>

      <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="분류">
        {tabs.map(({ tab: t, count }) => (
          <button
            key={t}
            type="button"
            role="tab"
            aria-selected={t === tab}
            onClick={() => setTab(t)}
            className={`min-h-11 rounded-lg border px-2.5 text-sm ${
              t === tab ? "border-slate-900 bg-slate-900 text-white" : "border-slate-300 hover:bg-slate-50"
            }`}
          >
            {t} <span className="tabular-nums opacity-70">{count}</span>
          </button>
        ))}
      </div>

      {selecting ? (
        <SelectBar
          chosen={photos.filter((p) => selected.has(p.id))}
          shown={shown}
          zipName={zipName}
          canResolve={me.role !== "supervisor"}
          onSelect={setSelected}
          onClose={stopSelecting}
        />
      ) : (
        <button
          type="button"
          onClick={() => setSelecting(true)}
          className="min-h-11 self-start rounded-lg border border-slate-300 px-3 text-sm hover:bg-slate-50"
        >
          여러 장 고르기
        </button>
      )}

      <Photos
        photos={shown}
        bySpace={showSpace}
        onOpen={selecting ? toggle : (p) => setOpenedId(p.id)}
        selected={selecting ? selected : undefined}
        empty={tab === "전체" ? "조건에 맞는 사진이 없습니다" : `조건에 맞는 ${tab} 사진이 없습니다`}
      />

      {opened && (
        <Viewer
          photo={opened}
          all={photos}
          me={me}
          siteName={siteName}
          embedded={embedded}
          onClose={() => setOpenedId("")}
        />
      )}
    </div>
  );
}

/** 여러 장 받기 (P-09, P-13) · 조치 완료 (P-15). 고른 사진을 zip 하나에 묶어 받거나 한 번에 조치 완료한다. 한 장이면 그 파일 그대로 */
function SelectBar({
  chosen,
  shown,
  zipName,
  canResolve,
  onSelect,
  onClose,
}: {
  chosen: Photo[];
  shown: Photo[];
  zipName: string;
  canResolve: boolean;
  onSelect: (ids: ReadonlySet<string>) => void;
  onClose: () => void;
}) {
  const router = useRouter();
  const [done, setDone] = useState<number | null>(null);
  const [resolving, setResolving] = useState(false);
  const [message, setMessage] = useState("");
  const abort = useRef<AbortController | null>(null);
  const tooMany = chosen.length > MAX_BATCH;
  const allShown = shown.length > 0 && shown.every((p) => chosen.some((c) => c.id === p.id));
  const open = chosen.filter((p) => p.actionState === "needed"); // 조치 필요만 조치 완료로 바꾼다. 일반 사진은 해당 없음

  useEffect(() => () => abort.current?.abort(), []);

  async function download(kind: FileKind) {
    setMessage("");
    if (chosen.length === 1) {
      window.location.assign(downloadUrl(chosen[0], kind));
      return;
    }
    abort.current = new AbortController();
    setDone(0);
    try {
      const { zip, failed } = await zipFiles(
        chosen.map((p) => fileOf(p, kind)),
        setDone,
        abort.current.signal,
      );
      if (failed.length === chosen.length) {
        setMessage("사진을 받지 못했습니다. 인터넷 연결을 확인하고 다시 시도하세요");
        return;
      }
      saveAs(zip, `${zipName}_${chosen.length - failed.length}장.zip`);
      setMessage(failed.length > 0 ? `${failed.length}장은 받지 못해 빼고 묶었습니다` : "");
    } catch (e) {
      if ((e as Error).name !== "AbortError") setMessage(`받지 못했습니다: ${(e as Error).message}`);
    } finally {
      setDone(null);
    }
  }

  const onDownload = (e: MouseEvent<HTMLButtonElement>) => download(e.currentTarget.dataset.kind as FileKind);

  async function resolve() {
    setResolving(true);
    setMessage("");
    const { error } = await createClient().rpc("set_photos_status", {
      p_photo_ids: open.map((p) => p.id),
      p_status: "resolved",
    });
    setResolving(false);
    if (error) {
      setMessage(error.message);
      return;
    }
    router.refresh();
    onClose();
  }

  const button = "min-h-11 rounded-lg border border-slate-300 px-2.5 hover:bg-slate-50 disabled:opacity-50";
  return (
    <div className="sticky top-0 z-10 flex flex-col gap-1 rounded-lg border border-slate-200 bg-white p-2 text-sm shadow-sm">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-semibold tabular-nums">{chosen.length}장 선택</span>
        <button
          type="button"
          disabled={done !== null}
          onClick={() => onSelect(new Set(allShown ? [] : [...chosen, ...shown].map((p) => p.id)))}
          className={button}
        >
          {allShown ? "모두 해제" : "이 탭 모두 선택"}
        </button>
        {done === null ? (
          (["original", "board"] as const).map((kind) => (
            <button
              key={kind}
              type="button"
              disabled={chosen.length === 0 || tooMany}
              data-kind={kind}
              onClick={onDownload}
              className="min-h-11 rounded-lg bg-slate-900 px-3 font-semibold text-white disabled:opacity-50"
            >
              {FILE_KIND_LABEL[kind]} 받기
            </button>
          ))
        ) : (
          <span className="font-semibold tabular-nums">
            준비 중 {done} / {chosen.length}
          </span>
        )}
        {canResolve && (
          <button
            type="button"
            disabled={open.length === 0 || tooMany || resolving || done !== null}
            onClick={resolve}
            className="min-h-11 rounded-lg bg-brand px-3 font-semibold text-white disabled:opacity-50"
          >
            {resolving ? "처리 중…" : `조치 완료 ${open.length}장`}
          </button>
        )}
        <button
          type="button"
          onClick={() => (done === null ? onClose() : abort.current?.abort())}
          className={button}
        >
          취소
        </button>
      </div>
      <p className={`text-xs ${tooMany || message ? "text-red-600" : "text-slate-500"}`}>
        {tooMany
          ? `한 번에 ${MAX_BATCH}장까지 고를 수 있습니다`
          : message || "사진을 눌러 고르세요. 원본은 촬영 화질 그대로이고 보드판이 없습니다. 보드판 사진은 보고서용입니다"}
      </p>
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
        className="min-h-11 rounded-lg border border-slate-300 bg-white px-2"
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
  selected,
  empty,
}: {
  photos: Photo[];
  bySpace: boolean;
  onOpen: (p: Photo) => void;
  selected?: ReadonlySet<string>;
  empty: string;
}) {
  if (!bySpace || photos.length === 0)
    return <PhotoGrid photos={photos} showSpace={bySpace} onOpen={onOpen} selected={selected} empty={empty} />;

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
            <PhotoGrid photos={list} showSpace={false} onOpen={onOpen} selected={selected} empty="" />
          </section>
        );
      })}
    </div>
  );
}

/** 최신순 썸네일 (P-05). 좁은 패널(약 350px)에서는 두 줄 (P-07). selected 를 주면 누를 때 고르기 (P-09) */
function PhotoGrid({
  photos,
  showSpace,
  onOpen,
  selected,
  empty,
}: {
  photos: Photo[];
  showSpace: boolean;
  onOpen: (p: Photo) => void;
  selected?: ReadonlySet<string>;
  empty: string;
}) {
  if (photos.length === 0) return empty ? <p className="text-sm text-slate-500">{empty}</p> : null;
  return (
    <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
      {photos.map((p) => {
        // 일반 파랑 · 조치 필요 노랑 · 조치 완료 초록 · 긴급 빨강 (긴급도 조치 완료면 초록, D-50).
        // 조치 완료 사진이 이어진 조치 전 사진은 보라 (D-52)
        const tone = toneOf(p.actionState, p.isUrgent, p.hasFix);
        return (
        <li key={p.id}>
          <button
            type="button"
            onClick={() => onOpen(p)}
            aria-pressed={selected ? selected.has(p.id) : undefined}
            className="flex w-full flex-col gap-1.5 text-left"
          >
            <span
              className={`relative block aspect-square overflow-hidden rounded-lg border-4 bg-slate-100 ${TONE_BORDER[tone]} ${
                selected?.has(p.id) ? "ring-4 ring-brand" : ""
              }`}
            >
              <Image src={p.thumbUrl} alt={`${workLabel({ name: p.workType, detail: p.workDetail })} ${p.note ?? ""}`} fill unoptimized sizes="200px" className="object-cover" />
              {selected && (
                <span
                  aria-hidden
                  className={`absolute left-1 top-1 flex h-6 w-6 items-center justify-center rounded border-2 text-sm font-bold ${
                    selected.has(p.id) ? "border-brand bg-brand text-white" : "border-white bg-black/30 text-transparent"
                  }`}
                >
                  ✓
                </span>
              )}
              <span className={`absolute right-1 top-1 rounded px-1.5 py-0.5 text-xs font-semibold ${TONE_CHIP[tone]}`}>
                {TONE_LABEL[tone]}
              </span>
              {p.isUrgent && tone !== "urgent" && (
                <span className="absolute bottom-1 left-1 rounded bg-red-600 px-1.5 py-0.5 text-xs font-bold text-white">긴급</span>
              )}
            </span>
            <span className="flex flex-wrap gap-1">
              {p.categoryKey.split(",").map((c) => (
                <span key={c} className="rounded bg-brand-soft px-1.5 text-xs font-semibold text-brand">
                  {c}
                </span>
              ))}
              <span className="text-xs text-slate-500">{workLabel({ name: p.workType, detail: p.workDetail })}</span>
            </span>
            {showSpace && <span className="truncate text-xs font-medium">{spaceLabel(p)}</span>}
            {p.note && (
              <span className="line-clamp-2 text-xs text-slate-700">
                <HighlightedNote text={p.note} />
              </span>
            )}
            <span className="text-xs text-slate-500">
              {dateText.format(new Date(p.takenAt))} · {p.uploaderName}
              {p.editedAt && " · 고침"}
            </span>
          </button>
        </li>
        );
      })}
    </ul>
  );
}

const noSubscribe = () => () => {};
const subscribeFullscreen = (cb: () => void) => {
  document.addEventListener("fullscreenchange", cb);
  return () => document.removeEventListener("fullscreenchange", cb);
};

/**
 * 크게 보기 (P-06) · 받기 (P-08, P-13) · 고치기 (P-10, P-11). 화면은 표시용 사진(긴 변 1920px, 보드판 합성).
 * 패널 안에서는 3D 보기에 알려 패널을 넓히고, 전체 화면 · 새 창으로 더 크게 본다 (D-43)
 */
function Viewer({
  photo,
  all,
  me,
  siteName,
  embedded,
  onClose,
}: {
  photo: Photo;
  all: Photo[]; // 같은 화면의 사진들 — 이어진 조치 전 · 후 사진을 찾는다 (D-52)
  me: Me;
  siteName: string;
  embedded: boolean;
  onClose: () => void;
}) {
  const stage = useRef<HTMLDivElement>(null);
  // 조치 전 · 후 비교 (P-19, D-52): 이 사진이 조치 완료면 이어진 조치 전 사진, 조치 전이면 이어진 조치 완료 사진(여럿일 수 있다)
  const pairs = useMemo(() => {
    const before = photo.resolvesPhotoId ? all.find((p) => p.id === photo.resolvesPhotoId) : undefined;
    if (before) return [{ before, after: photo }];
    return all.filter((p) => p.resolvesPhotoId === photo.id).map((after) => ({ before: photo, after }));
  }, [photo, all]);
  const [compare, setCompare] = useState(false);
  const [pairIndex, setPairIndex] = useState(0);
  const pair = pairs[Math.min(pairIndex, pairs.length - 1)];
  // 아이폰 사파리는 사진에 전체 화면을 지원하지 않아 버튼을 감춘다
  const canFullscreen = useSyncExternalStore(noSubscribe, () => document.fullscreenEnabled, () => false);
  const fullscreen = useSyncExternalStore(subscribeFullscreen, () => document.fullscreenElement !== null, () => false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  // 3D 보기의 옆 패널 안이면 패널을 넓혀 달라고 알린다. Revit 패널은 부모 화면이 없어 아무 일도 없다
  useEffect(() => {
    if (window.parent === window) return;
    window.parent.postMessage({ type: VIEWER_MESSAGE, open: true }, window.location.origin);
    return () => window.parent.postMessage({ type: VIEWER_MESSAGE, open: false }, window.location.origin);
  }, []);

  // 같은 사진 화면을 패널 모양 없이 새 창으로. 다른 모니터로 옮기거나 최대화해서 본다
  function openWindow() {
    const url = new URL(window.location.href);
    url.searchParams.delete("embed");
    url.searchParams.set("photo", photo.id);
    window.open(url, "_blank", "noopener");
  }

  return (
    <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 flex flex-col bg-black/90 p-3" onClick={onClose}>
      <div className="flex items-start justify-between gap-3 text-sm text-white">
        <div className="flex min-w-0 flex-col gap-0.5">
          <span className="font-semibold">
            {photo.isUrgent && <span className="mr-1.5 rounded bg-red-600 px-1.5 py-0.5 text-xs">긴급</span>}
            {photo.categoryKey} · {workFullLabel({ tech: photo.workTech, name: photo.workType, detail: photo.workDetail })} · {toneOf(photo.actionState, photo.isUrgent, photo.hasFix) === "fixed" ? "조치됨(전)" : ACTION_LABEL[photo.actionState]}
          </span>
          <span className="text-white/80">
            {photo.buildingName} {spaceLabel(photo)} · {dateText.format(new Date(photo.takenAt))} · {photo.uploaderName}
          </span>
          {photo.note && (
            <span>
              <HighlightedNote text={photo.note} />
            </span>
          )}
          <span className="text-xs text-white/60">사진을 누르면 2배로 커지고, 커진 채 끌면 옮겨 봅니다</span>
        </div>
        <button type="button" onClick={onClose} className="min-h-11 shrink-0 rounded border border-white/40 px-3">
          닫기
        </button>
      </div>
      <div className="mt-2 flex flex-wrap gap-2 text-sm text-white" onClick={(e) => e.stopPropagation()}>
        <a
          href={downloadUrl(photo, "original")}
          title="촬영한 화질 그대로 받습니다. 원본에는 보드판이 없습니다"
          className="inline-flex min-h-11 items-center rounded bg-white px-3 font-semibold text-slate-900"
        >
          원본 받기
        </a>
        <a
          href={downloadUrl(photo, "board")}
          title="보드판이 합성된 사진을 받습니다 (긴 변 1920px). 보고서에 넣을 때 씁니다"
          className="inline-flex min-h-11 items-center rounded bg-white px-3 font-semibold text-slate-900"
        >
          보드판 사진 받기
        </a>
        {canFullscreen && (
          <button type="button" onClick={() => stage.current?.requestFullscreen()} className="min-h-11 rounded border border-white/40 px-3">
            전체 화면
          </button>
        )}
        {embedded && (
          <button type="button" onClick={openWindow} className="min-h-11 rounded border border-white/40 px-3">
            새 창으로 보기
          </button>
        )}
        {pair && (
          <button
            type="button"
            aria-pressed={compare}
            onClick={() => setCompare(!compare)}
            className={`min-h-11 rounded px-3 font-semibold ${compare ? "bg-violet-600 text-white" : "border border-violet-300 text-violet-200"}`}
          >
            조치 전·후 비교{pairs.length > 1 ? ` (${pairs.length}장)` : ""}
          </button>
        )}
        {compare && pairs.length > 1 && (
          <select
            aria-label="비교할 조치 완료 사진"
            value={pairIndex}
            onChange={(e) => setPairIndex(Number(e.target.value))}
            className="min-h-11 rounded border border-white/40 bg-black px-2"
          >
            {pairs.map((x, i) => (
              <option key={x.after.id} value={i}>
                조치 후 {i + 1} · {dateText.format(new Date(x.after.takenAt))}
              </option>
            ))}
          </select>
        )}
        <PhotoActions photo={photo} me={me} siteName={siteName} />
      </div>
      <div ref={stage} className="relative mt-3 min-h-0 flex-1 bg-black [&:fullscreen]:mt-0">
        {compare && pair ? (
          <div className="absolute inset-0 grid grid-rows-2 gap-2 md:grid-cols-2 md:grid-rows-1">
            {(
              [
                ["조치 전", "bg-violet-600", pair.before],
                ["조치 후", "bg-emerald-600", pair.after],
              ] as const
            ).map(([label, chip, p]) => (
              <div key={label} className="relative min-h-0 overflow-hidden">
                <ZoomImage key={p.id} src={p.displayUrl} alt={`${label} ${p.note ?? p.workType}`} />
                <span className={`pointer-events-none absolute left-2 top-2 rounded px-2 py-1 text-sm font-bold text-white ${chip}`}>{label}</span>
                <span className="pointer-events-none absolute bottom-2 left-2 rounded bg-black/60 px-2 py-0.5 text-xs text-white">
                  {dateText.format(new Date(p.takenAt))} · {p.uploaderName}
                </span>
              </div>
            ))}
          </div>
        ) : (
          <ZoomImage key={photo.id} src={photo.displayUrl} alt={photo.note ?? photo.workType} />
        )}
        {fullscreen && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              document.exitFullscreen();
            }}
            className="absolute right-3 top-3 min-h-11 rounded bg-black/60 px-3 text-sm text-white"
          >
            전체 화면 끝내기
          </button>
        )}
      </div>
    </div>
  );
}

const clamp = (v: number) => Math.min(100, Math.max(0, v));

/** 크게 본 사진. 누르면 누른 자리를 2배로, 커진 채 끌면 옮겨 본다. 다시 누르면 원래대로 (P-06) */
function ZoomImage({ src, alt }: { src: string; alt: string }) {
  const [focus, setFocus] = useState<{ x: number; y: number } | null>(null); // 확대 중심 (%)
  const drag = useRef<{ x: number; y: number; moved: boolean } | null>(null);

  function onPointerUp(e: PointerEvent<HTMLDivElement>) {
    const d = drag.current;
    drag.current = null;
    if (d?.moved) return;
    const r = e.currentTarget.getBoundingClientRect();
    setFocus(focus ? null : { x: ((e.clientX - r.left) / r.width) * 100, y: ((e.clientY - r.top) / r.height) * 100 });
  }

  function onPointerMove(e: PointerEvent<HTMLDivElement>) {
    const d = drag.current;
    if (!d || !focus) return;
    const r = e.currentTarget.getBoundingClientRect();
    const dx = e.clientX - d.x;
    const dy = e.clientY - d.y;
    if (Math.abs(dx) + Math.abs(dy) > 3) d.moved = true;
    d.x = e.clientX;
    d.y = e.clientY;
    // 2배로 그린 사진은 확대 중심을 반대로 옮겨야 손가락을 따라온다
    setFocus({ x: clamp(focus.x - (dx / r.width) * 100), y: clamp(focus.y - (dy / r.height) * 100) });
  }

  return (
    <div
      className={`absolute inset-0 overflow-hidden ${focus ? "cursor-grab touch-none" : "cursor-zoom-in"}`}
      onClick={(e) => e.stopPropagation()}
      onPointerDown={(e) => {
        drag.current = { x: e.clientX, y: e.clientY, moved: false };
        e.currentTarget.setPointerCapture(e.pointerId);
      }}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={() => (drag.current = null)}
    >
      <div
        className="absolute inset-0"
        style={focus ? { transform: "scale(2)", transformOrigin: `${focus.x}% ${focus.y}%` } : undefined}
      >
        <Image src={src} alt={alt} fill unoptimized sizes="100vw" draggable={false} className="select-none object-contain" />
      </div>
    </div>
  );
}
