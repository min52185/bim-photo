"use client";

import type { KeyboardEvent } from "react";
import type { DemoRoom } from "./demo-site";

// 예시 층의 평면도 (C-01, D-32). 3D 건물을 쓸 수 없을 때와 키보드로 방을 고를 때의 화면이다

const AXES_X: [string, number][] = [
  ["1", 70],
  ["2", 240],
  ["3", 420],
  ["4", 630],
];
const AXES_Y: [string, number][] = [
  ["A", 70],
  ["B", 200],
  ["C", 250],
  ["D", 390],
];

export function PlanDemo({
  rooms,
  pickedId,
  onPick,
}: {
  rooms: DemoRoom[];
  pickedId: string;
  onPick: (room: DemoRoom) => void;
}) {
  const onKey = (e: KeyboardEvent, room: DemoRoom) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      onPick(room);
    }
  };

  return (
    <svg viewBox="0 0 680 420" role="group" aria-label="예시 평면도. 방을 누르면 그 공간의 보드판이 나옵니다" className="block h-auto w-full bg-white">
      <Axes />
      {rooms.map((room) => {
        const on = room.id === pickedId;
        const [x, y] = room.label;
        return (
          <g
            key={room.id}
            role="button"
            tabIndex={0}
            aria-pressed={on}
            aria-label={`${room.location}, 사진 ${room.photos}장`}
            onClick={() => onPick(room)}
            onKeyDown={(e) => onKey(e, room)}
            className="group cursor-pointer outline-none"
          >
            <polygon
              points={room.points.join(" ")}
              className={`transition-colors duration-150 ${
                on ? "fill-signal" : room.photos > 0 ? "fill-brand-soft group-hover:fill-[#c7ddcf]" : "fill-white group-hover:fill-slate-100"
              } stroke-slate-900 group-focus-visible:stroke-brand`}
              strokeWidth={on ? 2.5 : 1.75}
            />
            <text x={x} y={y - 7} textAnchor="middle" className="fill-slate-900 text-[12.5px] font-semibold max-sm:text-[17px]">
              {room.id}
            </text>
            <text x={x} y={y + 8} textAnchor="middle" className="fill-slate-700 text-[11px] max-sm:hidden">
              {room.name}
            </text>
          </g>
        );
      })}
      <Fixtures />
      <PhotoCounts rooms={rooms} />
    </svg>
  );
}

/** 도면의 축선과 번호 */
function Axes() {
  return (
    <g aria-hidden className="stroke-slate-400" strokeWidth={0.75} strokeDasharray="14 4 2 4">
      {AXES_X.map(([label, x]) => (
        <g key={label}>
          <line x1={x} y1={32} x2={x} y2={404} />
          <circle cx={x} cy={18} r={12} className="fill-white" strokeDasharray="none" />
          <text x={x} y={22} textAnchor="middle" strokeWidth={0} className="fill-slate-600 text-[11px]">
            {label}
          </text>
        </g>
      ))}
      {AXES_Y.map(([label, y]) => (
        <g key={label}>
          <line x1={34} y1={y} x2={660} y2={y} />
          <circle cx={20} cy={y} r={12} className="fill-white" strokeDasharray="none" />
          <text x={20} y={y + 4} textAnchor="middle" strokeWidth={0} className="fill-slate-600 text-[11px]">
            {label}
          </text>
        </g>
      ))}
    </g>
  );
}

/** 문 · 위생기구 · 계단 · 승강기 — 도면으로 보이게 하는 선. 누르는 데 방해되지 않게 이벤트를 받지 않는다 */
function Fixtures() {
  return (
    <g aria-hidden pointerEvents="none" fill="none" className="stroke-slate-500" strokeWidth={1}>
      <path d="M188 200v-26a26 26 0 0 1 26 26M268 200v-26a26 26 0 0 1 26 26M500 200v-26a26 26 0 0 1 26 26M280 250v26a26 26 0 0 0 26-26M480 250v26a26 26 0 0 0 26-26" />
      <path d="M140 170v-22a22 22 0 0 0-22 22M350 170v-22a22 22 0 0 1 22 22" />
      <ellipse cx={84} cy={152} rx={5} ry={7} />
      <ellipse cx={406} cy={152} rx={5} ry={7} />
      <path d="M82 262h66M82 274h66M82 286h66M82 298h66M82 310h66M82 322h66M82 334h66M82 346h66M115 262v84" />
      <path d="M172 262h46v38h-46zM172 262l46 38M218 262l-46 38" />
      <path d="M172 332h46v38h-46zM172 332l46 38M218 332l-46 38" />
    </g>
  );
}

function PhotoCounts({ rooms }: { rooms: DemoRoom[] }) {
  return (
    <g aria-hidden pointerEvents="none">
      {rooms
        .filter((r) => r.photos > 0)
        .map((room) => {
          const [x, y] = room.corner;
          return (
            <g key={room.id}>
              <circle cx={x} cy={y} r={9} className="fill-brand max-sm:[r:13px]" />
              <text x={x} y={y + 4} textAnchor="middle" className="fill-white text-[11px] font-semibold max-sm:text-[17px]">
                {room.photos}
              </text>
            </g>
          );
        })}
    </g>
  );
}

/** 사진에 합성되는 보드판과 같은 칸 (색과 모양은 사이트 디자인에 맞춘다) */
export function BoardTable({ room }: { room: DemoRoom }) {
  const board = room.board;
  const rows: [string, string][] = [
    ["공사명", "예시 공동주택 신축공사"],
    ["위치", room.location],
    ["구분", board?.category ?? ""],
    ["공종", board?.work ?? ""],
    ["내용", board?.note ?? "아직 올라온 사진이 없습니다"],
    ["일시", board?.when ?? ""],
    ["작성자", board?.author ?? ""],
  ];
  return (
    <div className="overflow-hidden rounded-2xl bg-white shadow-card ring-1 ring-slate-200/70">
      <table aria-live="polite" className="w-full border-separate border-spacing-0 text-sm">
        <caption className="sr-only">{room.location} 보드판</caption>
        <tbody className="[&>tr:last-child>*]:border-b-0">
          {rows.map(([key, value]) => (
            <tr key={key} className="h-10">
              <th
                scope="row"
                className="w-20 border-b border-white bg-brand-soft px-4 text-left text-xs font-semibold text-brand"
              >
                {key}
              </th>
              <td className="border-b border-slate-100 px-4 py-1.5 tabular-nums text-slate-900">{value}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
