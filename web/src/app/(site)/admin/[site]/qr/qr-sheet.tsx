"use client";

import { useState } from "react";
import { flushSync } from "react-dom";

export type QrCard = {
  code: string;
  url: string;
  svg: string; // qrcode 라이브러리가 서버에서 만든 SVG
  building: string;
  level: string;
  unit: string;
  roomNumber: string;
  label: string; // 사람이 읽는 이름표 "101동 308호 욕실" (Q-02)
};

const uniq = (v: string[]) => [...new Set(v.filter(Boolean))];

/**
 * 동 · 층 · 호로 거르고, 공간을 하나씩 골라 인쇄 (A-02). 인쇄할 때는 고르는 칸 · 위쪽 줄이 빠진다.
 * 고른 것이 있으면 고른 것만, 없으면 지금 보이는 것을 인쇄한다. 고른 것은 동 · 층을 바꿔도 남는다
 */
export function QrSheet({ cards, siteName, localOrigin }: { cards: QrCard[]; siteName: string; localOrigin: string | null }) {
  const [building, setBuilding] = useState("");
  const [level, setLevel] = useState("");
  const [unit, setUnit] = useState("");
  const [picked, setPicked] = useState<Set<string>>(() => new Set());
  const [onlyPicked, setOnlyPicked] = useState(false);

  const inBuilding = cards.filter((c) => !building || c.building === building);
  const inLevel = inBuilding.filter((c) => !level || c.level === level);
  const filtered = inLevel.filter((c) => !unit || (unit === "공용부" ? !c.unit : c.unit === unit));
  const shown = onlyPicked && picked.size > 0 ? cards.filter((c) => picked.has(c.code)) : filtered;
  const allShownPicked = shown.length > 0 && shown.every((c) => picked.has(c.code));

  // 거르기를 바꾸면 고른 것만 보기는 끈다 — 고르던 것을 이어서 고를 수 있게
  const filterBy = (set: (v: string) => void) => (v: string) => {
    set(v);
    setOnlyPicked(false);
  };
  const toggle = (code: string) =>
    setPicked((prev) => {
      const next = new Set(prev);
      if (next.has(code)) next.delete(code);
      else next.add(code);
      return next;
    });
  const pickShown = (on: boolean) =>
    setPicked((prev) => {
      const next = new Set(prev);
      for (const c of shown) {
        if (on) next.add(c.code);
        else next.delete(c.code);
      }
      return next;
    });
  const print = () => {
    // 고른 것이 있으면 화면도 고른 것만 보여준 뒤 인쇄 — 화면과 종이가 같게
    if (picked.size > 0) flushSync(() => setOnlyPicked(true));
    window.print();
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-3 print:hidden">
        {localOrigin && (
          <p className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
            지금 주소({localOrigin})는 내 컴퓨터 주소라 폰에서 열리지 않습니다. 붙일 QR은 사이트를 배포한 뒤(환경 변수{" "}
            <code>SITE_URL</code>) 출력하세요. 화면 확인용으로는 괜찮습니다.
          </p>
        )}
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <Pick
            label="동"
            value={building}
            onChange={filterBy((v) => {
              setBuilding(v);
              setLevel("");
              setUnit("");
            })}
            options={uniq(cards.map((c) => c.building))}
          />
          <Pick
            label="층"
            value={level}
            onChange={filterBy((v) => {
              setLevel(v);
              setUnit("");
            })}
            options={uniq(inBuilding.map((c) => c.level))}
          />
          <Pick
            label="호"
            value={unit}
            onChange={filterBy(setUnit)}
            options={[...uniq(inLevel.map((c) => c.unit)), ...(inLevel.some((c) => !c.unit) ? ["공용부"] : [])]}
          />
          <span className="text-slate-500">{filtered.length}장</span>
          <button
            type="button"
            onClick={print}
            className="ml-auto rounded-lg bg-brand px-4 py-2 font-semibold text-white hover:opacity-90"
          >
            {picked.size > 0 ? `고른 ${picked.size}장 인쇄` : `보이는 ${filtered.length}장 인쇄`}
          </button>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <button
            type="button"
            onClick={() => pickShown(!allShownPicked)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 hover:bg-slate-50"
          >
            {allShownPicked ? `보이는 ${shown.length}장 고르기 풀기` : `보이는 ${shown.length}장 모두 고르기`}
          </button>
          {picked.size > 0 && (
            <>
              <span className="font-semibold text-brand">{picked.size}장 고름</span>
              <label className="flex items-center gap-1.5">
                <input type="checkbox" checked={onlyPicked} onChange={(e) => setOnlyPicked(e.target.checked)} />
                고른 것만 보기
              </label>
              <button
                type="button"
                onClick={() => {
                  setPicked(new Set());
                  setOnlyPicked(false);
                }}
                className="text-slate-500 underline-offset-2 hover:underline"
              >
                모두 풀기
              </button>
            </>
          )}
          <span className="text-slate-500">QR을 눌러 하나씩 고를 수 있습니다. 고르지 않으면 보이는 것을 모두 인쇄합니다.</span>
        </div>
      </div>

      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 print:grid-cols-3 print:gap-2">
        {shown.map((c) => {
          const on = picked.has(c.code);
          return (
            <li key={c.code} className="break-inside-avoid">
              <label
                className={`relative flex cursor-pointer flex-col items-center gap-1 rounded-lg border p-3 text-center print:cursor-auto print:border-slate-300 print:bg-white print:ring-0 ${
                  on ? "border-brand bg-brand-soft ring-2 ring-brand" : "border-slate-300 hover:border-slate-400"
                }`}
              >
                <input
                  type="checkbox"
                  checked={on}
                  onChange={() => toggle(c.code)}
                  aria-label={`${c.label} 고르기`}
                  className="absolute left-2 top-2 h-4 w-4 print:hidden"
                />
                <div className="w-full max-w-40" dangerouslySetInnerHTML={{ __html: c.svg }} />
                <p className="text-base font-bold leading-tight">{c.label}</p>
                <p className="text-[10px] text-slate-500">
                  {siteName} · {c.code}
                </p>
              </label>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function Pick({ label, value, onChange, options }: { label: string; value: string; onChange: (v: string) => void; options: string[] }) {
  return (
    <label className="flex items-center gap-1.5">
      <span className="text-slate-500">{label}</span>
      <select value={value} onChange={(e) => onChange(e.target.value)} className="rounded-lg border border-slate-300 bg-white px-2 py-1">
        <option value="">전체</option>
        {options.map((o) => (
          <option key={o} value={o}>
            {o}
          </option>
        ))}
      </select>
    </label>
  );
}
