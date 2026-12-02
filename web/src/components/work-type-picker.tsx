"use client";

import { useState } from "react";
import {
  ETC_TECH,
  detailsOf,
  inList,
  namesOf,
  sameWork,
  techsOf,
  workFullLabel,
  type WorkPick,
  type WorkRow,
} from "@/lib/work-types";

const DIRECT = "__direct__";

/**
 * 공종 고르기 (W-09, D-48): 기술 → 공종 → 세부공종(고르지 않아도 됨), 또는 공종 직접 입력.
 * 현장 웹(올리기)과 사진 화면(고치기)이 같이 쓴다. rows 가 null 이면 목록을 읽는 중
 */
export function WorkTypePicker({
  rows,
  value,
  onChange,
  recent = [],
  fieldClass,
}: {
  rows: WorkRow[] | null;
  value: WorkPick;
  onChange: (w: WorkPick) => void;
  recent?: WorkPick[];
  fieldClass: string;
}) {
  // 고른 기술. 기술이 빈 줄은 "기타"로 보인다
  const [techSel, setTechSel] = useState(value.tech || (value.name ? ETC_TECH : ""));
  const [directOn, setDirectOn] = useState(false);
  // 목록에 없는 값(예전 공종 · 직접 입력한 공종)은 직접 입력 칸에 보인다
  const direct = directOn || (rows !== null && value.name !== "" && !inList(rows, value));

  const list = rows ?? [];
  const techs = techsOf(list);
  const names = techSel ? namesOf(list, techSel) : [];
  const details = value.name && !direct ? detailsOf(list, techSel, value.name) : [];
  const shortcuts = recent.filter((w) => w.name && inList(list, w)).slice(0, 5);
  const techValue = (t: string) => (t === ETC_TECH ? "" : t);

  function chooseTech(v: string) {
    if (v === DIRECT) {
      setDirectOn(true);
      setTechSel("");
      onChange({ tech: "", name: "", detail: "" });
      return;
    }
    setDirectOn(false);
    setTechSel(v);
    // 공종이 하나뿐인 기술(예: 기계)은 바로 고른다
    const only = v ? namesOf(list, v) : [];
    onChange({ tech: techValue(v), name: only.length === 1 ? only[0] : "", detail: "" });
  }

  function pick(w: WorkPick) {
    setDirectOn(false);
    setTechSel(w.tech || ETC_TECH);
    onChange(w);
  }

  return (
    <div className="flex flex-col gap-2">
      {shortcuts.length > 0 && (
        <div className="flex flex-wrap gap-1.5" aria-label="최근 쓴 공종">
          {shortcuts.map((w) => {
            const on = !direct && sameWork(w, value);
            return (
              <button
                key={workFullLabel(w)}
                type="button"
                aria-pressed={on}
                onClick={() => pick(w)}
                className={`rounded-full border px-3 py-1.5 text-sm ${on ? "border-brand bg-brand text-white" : "border-slate-300 bg-white"}`}
              >
                {workFullLabel(w)}
              </button>
            );
          })}
        </div>
      )}

      <select
        aria-label="기술"
        value={direct ? DIRECT : techSel}
        onChange={(e) => chooseTech(e.target.value)}
        disabled={rows === null}
        className={fieldClass}
      >
        <option value="">{rows === null ? "공종 목록을 읽는 중…" : "기술을 고르세요 (건축 · 기계 · 전기 …)"}</option>
        {techs.map((t) => (
          <option key={t} value={t}>
            {t}
          </option>
        ))}
        <option value={DIRECT}>공종 직접 입력…</option>
      </select>

      {direct ? (
        <input
          value={value.name}
          onChange={(e) => onChange({ tech: "", name: e.target.value, detail: "" })}
          maxLength={30}
          placeholder="공종 직접 입력"
          aria-label="공종 직접 입력"
          className={fieldClass}
        />
      ) : (
        techSel && (
          <select
            aria-label="공종"
            value={value.name}
            onChange={(e) => onChange({ tech: techValue(techSel), name: e.target.value, detail: "" })}
            className={fieldClass}
          >
            <option value="">공종을 고르세요</option>
            {names.map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
        )
      )}

      {details.length > 0 && (
        <select
          aria-label="세부공종"
          value={value.detail}
          onChange={(e) => onChange({ ...value, detail: e.target.value })}
          className={fieldClass}
        >
          <option value="">세부공종 (고르지 않아도 됩니다)</option>
          {details.map((d) => (
            <option key={d} value={d}>
              {d}
            </option>
          ))}
        </select>
      )}
    </div>
  );
}
