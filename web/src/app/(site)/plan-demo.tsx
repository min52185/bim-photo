"use client";

import { useState, type KeyboardEvent } from "react";

// 소개 화면의 평면도 (C-01). 방을 누르면 그 공간의 보드판이 나온다 — 실제 서비스가 하는 일을 그대로 보여준다.
// 평면과 내용은 예시로 그린 것이고, 보드판 칸은 실제 합성과 같다 (src/lib/board.ts)

type Board = { category: string; work: string; note: string; when: string; author: string };

type Room = {
  id: string;
  name: string;
  location: string;
  points: string; // 방 윤곽
  label: [number, number];
  corner: [number, number]; // 사진 수를 놓는 방 모서리
  photos: number;
  board?: Board;
};

const rooms: Room[] = [
  {
    id: "301-01",
    name: "거실",
    location: "101동 3층 301호 거실",
    points: "70,70 240,70 240,200 140,200 140,140 70,140",
    label: [172, 112],
    corner: [226, 84],
    photos: 2,
    board: { category: "시공", work: "창호", note: "창틀 실링 마감 상태 확인", when: "2026-10-28 10:14", author: "현장 기사" },
  },
  {
    id: "301-02",
    name: "욕실",
    location: "101동 3층 301호 욕실",
    points: "70,140 140,140 140,200 70,200",
    label: [105, 184],
    corner: [127, 150],
    photos: 3,
    board: { category: "품질", work: "방수", note: "담수 시험 48시간, 누수 없음", when: "2026-10-29 14:32", author: "품질 담당" },
  },
  {
    id: "302-01",
    name: "거실",
    location: "101동 3층 302호 거실",
    points: "240,70 420,70 420,140 350,140 350,200 240,200",
    label: [305, 112],
    corner: [336, 84],
    photos: 0,
  },
  {
    id: "302-02",
    name: "욕실",
    location: "101동 3층 302호 욕실",
    points: "350,140 420,140 420,200 350,200",
    label: [385, 184],
    corner: [407, 150],
    photos: 1,
    board: { category: "시공", work: "타일", note: "벽 타일 줄눈 시공 전 확인", when: "2026-10-27 16:05", author: "현장 기사" },
  },
  {
    id: "303-01",
    name: "거실",
    location: "101동 3층 303호 거실",
    points: "420,70 630,70 630,200 420,200",
    label: [525, 130],
    corner: [616, 84],
    photos: 0,
  },
  {
    id: "302",
    name: "3층 복도",
    location: "101동 3층 복도",
    points: "70,200 630,200 630,250 70,250",
    label: [350, 230],
    corner: [616, 225],
    photos: 4,
    board: { category: "안전", work: "가설", note: "안전난간 높이 부족, 조치 요청", when: "2026-10-29 09:21", author: "안전 관리자" },
  },
  {
    id: "S1",
    name: "계단실",
    location: "101동 3층 계단실",
    points: "70,250 160,250 160,390 70,390",
    label: [115, 374],
    corner: [146, 376],
    photos: 0,
  },
  {
    id: "EV",
    name: "승강기",
    location: "101동 3층 승강기",
    points: "160,250 230,250 230,320 160,320",
    label: [195, 312],
    corner: [219, 311],
    photos: 0,
  },
  {
    id: "PD",
    name: "PD실",
    location: "101동 3층 PD실",
    points: "160,320 230,320 230,390 160,390",
    label: [195, 382],
    corner: [219, 381],
    photos: 1,
    board: { category: "품질", work: "설비", note: "배관 관통부 내화 충전 확인", when: "2026-10-28 13:40", author: "품질 담당" },
  },
  {
    id: "304-01",
    name: "거실",
    location: "101동 3층 304호 거실",
    points: "230,250 430,250 430,390 230,390",
    label: [330, 325],
    corner: [416, 264],
    photos: 0,
  },
  {
    id: "305-01",
    name: "거실",
    location: "101동 3층 305호 거실",
    points: "430,250 630,250 630,390 430,390",
    label: [530, 325],
    corner: [616, 264],
    photos: 2,
    board: { category: "시공", work: "미장", note: "바닥 미장 평활도 확인", when: "2026-10-26 11:48", author: "현장 기사" },
  },
];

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

export function PlanDemo() {
  const [pickedId, setPickedId] = useState("301-02");
  const picked = rooms.find((r) => r.id === pickedId) ?? rooms[0];

  const onKey = (e: KeyboardEvent, id: string) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      setPickedId(id);
    }
  };

  return (
    <figure className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_19rem] lg:items-start">
      <div className="overflow-hidden border border-slate-300 bg-white">
        <svg viewBox="0 0 680 420" role="group" aria-label="예시 평면도. 방을 누르면 그 공간의 보드판이 나옵니다" className="block h-auto w-full">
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
                onClick={() => setPickedId(room.id)}
                onKeyDown={(e) => onKey(e, room.id)}
                className="group cursor-pointer outline-none"
              >
                <polygon
                  points={room.points}
                  className={`transition-colors duration-150 ${
                    on ? "fill-signal" : room.photos > 0 ? "fill-brand-soft group-hover:fill-[#c7ddcf]" : "fill-white group-hover:fill-slate-100"
                  } stroke-slate-900 group-focus-visible:stroke-brand`}
                  strokeWidth={on ? 2.5 : 1.75}
                />
                <text x={x} y={y - 7} textAnchor="middle" className="fill-slate-900 text-[12.5px] font-semibold max-sm:text-[19px]">
                  {room.id}
                </text>
                <text x={x} y={y + 8} textAnchor="middle" className="fill-slate-700 text-[11px] max-sm:hidden">
                  {room.name}
                </text>
              </g>
            );
          })}
          <Fixtures />
          <PhotoCounts />
        </svg>
      </div>

      <div className="flex flex-col gap-2">
        <BoardTable room={picked} />
        <figcaption className="text-sm text-slate-600">
          평면도의 방을 눌러 보세요. 숫자는 그 공간에 붙은 사진 수입니다. 예시 현장입니다.
        </figcaption>
      </div>
    </figure>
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

function PhotoCounts() {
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

/** 사진에 합성되는 보드판과 같은 칸 · 같은 색 */
function BoardTable({ room }: { room: Room }) {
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
    <table aria-live="polite" className="w-full border-collapse border-2 border-brand bg-white text-sm">
      <caption className="sr-only">{room.location} 보드판</caption>
      <tbody>
        {rows.map(([key, value]) => (
          <tr key={key} className="h-9">
            <th scope="row" className="w-16 border border-brand bg-brand px-2 text-left font-medium text-white">
              {key}
            </th>
            <td className="border border-brand px-2.5 py-1 tabular-nums text-slate-900">{value}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
