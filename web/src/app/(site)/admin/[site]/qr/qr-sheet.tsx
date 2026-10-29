"use client";

import { useState } from "react";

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

/** 동 · 층 · 호로 골라 인쇄 (A-02). 인쇄할 때는 고르는 칸 · 위쪽 줄이 빠진다 */
export function QrSheet({ cards, siteName, localOrigin }: { cards: QrCard[]; siteName: string; localOrigin: string | null }) {
  const [building, setBuilding] = useState("");
  const [level, setLevel] = useState("");
  const [unit, setUnit] = useState("");

  const inBuilding = cards.filter((c) => !building || c.building === building);
  const inLevel = inBuilding.filter((c) => !level || c.level === level);
  const shown = inLevel.filter((c) => !unit || (unit === "공용부" ? !c.unit : c.unit === unit));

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
            onChange={(v) => {
              setBuilding(v);
              setLevel("");
              setUnit("");
            }}
            options={uniq(cards.map((c) => c.building))}
          />
          <Pick
            label="층"
            value={level}
            onChange={(v) => {
              setLevel(v);
              setUnit("");
            }}
            options={uniq(inBuilding.map((c) => c.level))}
          />
          <Pick
            label="호"
            value={unit}
            onChange={setUnit}
            options={[...uniq(inLevel.map((c) => c.unit)), ...(inLevel.some((c) => !c.unit) ? ["공용부"] : [])]}
          />
          <span className="text-slate-500">{shown.length}장</span>
          <button
            type="button"
            onClick={() => window.print()}
            className="ml-auto rounded-lg bg-brand px-4 py-2 font-semibold text-white hover:opacity-90"
          >
            인쇄
          </button>
        </div>
      </div>

      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 print:grid-cols-3 print:gap-2">
        {shown.map((c) => (
          <li key={c.code} className="flex break-inside-avoid flex-col items-center gap-1 rounded-lg border border-slate-300 p-3 text-center">
            <div className="w-full max-w-40" dangerouslySetInnerHTML={{ __html: c.svg }} />
            <p className="text-base font-bold leading-tight">{c.label}</p>
            <p className="text-[10px] text-slate-500">
              {siteName} · {c.code}
            </p>
          </li>
        ))}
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
