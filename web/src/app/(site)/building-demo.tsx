"use client";

import { useEffect, useRef, useState } from "react";
import type { BuildingScene } from "./building-scene";
import { firstRoomOn, FLOORS, roomsOn, type DemoRoom } from "./demo-site";
import { BoardTable, PlanDemo } from "./plan-demo";

// 소개 화면의 3D 건물 (C-01, D-32). 실제 3D 보기처럼 층을 고르고 방을 누르면 보드판이 바뀐다.
// 3D 코드는 이 화면에서만 불러온다. 3D를 쓸 수 없으면 같은 내용의 평면도로 보여준다

const START_FLOOR = 3;
const TURN = Math.PI / 6;

export function BuildingDemo() {
  const host = useRef<HTMLDivElement>(null);
  const scene = useRef<BuildingScene | null>(null);
  const shownFloor = useRef(START_FLOOR); // 장면을 다시 만들 때 지금 고른 층으로 연다
  const [floor, setFloor] = useState(START_FLOOR);
  const [roomId, setRoomId] = useState(firstRoomOn(START_FLOOR).id);
  const [view, setView] = useState<"3d" | "plan">("3d");
  const [status, setStatus] = useState<"loading" | "ready" | "failed">("loading");

  const rooms = roomsOn(floor);
  const room = rooms.find((r) => r.id === roomId) ?? firstRoomOn(floor);

  function chooseFloor(next: number) {
    shownFloor.current = next;
    setFloor(next);
    setRoomId(firstRoomOn(next).id);
  }

  useEffect(() => {
    if (view !== "3d" || !host.current) return;
    const target = host.current;
    let closed = false;
    let timer = 0;
    let built: BuildingScene | null = null;
    import("./building-scene")
      .then(({ BuildingScene }) => {
        if (closed) return;
        const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        built = new BuildingScene(
          target,
          {
            onPickRoom: (r: DemoRoom) => setRoomId(r.id),
            onPickFloor: chooseFloor,
          },
          still,
        );
        scene.current = built;
        setStatus("ready");
        built.setFloor(null);
        // 처음 한 번 건물 전체를 보여주고 층을 연다 — 층을 열어 볼 수 있다는 것을 알려주는 움직임
        const opening = built;
        timer = window.setTimeout(() => {
          opening.setRoom(firstRoomOn(shownFloor.current).id);
          opening.setFloor(shownFloor.current);
        }, still ? 0 : 900);
      })
      .catch(() => {
        if (closed) return;
        setStatus("failed");
        setView("plan");
      });
    return () => {
      closed = true;
      clearTimeout(timer);
      built?.dispose();
      scene.current = null;
    };
    // 층 · 방은 아래 효과에서 맞춘다. 장면은 3D 화면을 열 때 한 번만 만든다
  }, [view]);

  useEffect(() => {
    scene.current?.setFloor(floor);
  }, [floor]);

  useEffect(() => {
    scene.current?.setRoom(room.id);
  }, [room.id]);

  const control = "flex min-h-11 min-w-11 items-center justify-center border px-2 text-sm font-medium";
  const idle = "border-slate-300 bg-white hover:border-slate-900";

  return (
    <figure className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_19rem] lg:items-start">
      <div className="relative">
        {view === "3d" ? (
          <div ref={host} className="relative h-[24rem] overflow-hidden sm:h-[32rem] lg:h-[36rem]">
            {status === "loading" && (
              <p className="absolute inset-0 flex items-center justify-center text-sm text-slate-600">3D 건물을 불러오는 중…</p>
            )}
          </div>
        ) : (
          <div className="overflow-hidden border border-slate-300">
            <PlanDemo rooms={rooms} pickedId={room.id} onPick={(r) => setRoomId(r.id)} />
          </div>
        )}

        <div
          role="group"
          aria-label="층 고르기"
          className={`flex gap-1 ${view === "3d" ? "absolute left-0 top-0 flex-col" : "mt-3 flex-wrap"}`}
        >
          {FLOORS.map((f) => (
            <button
              key={f}
              type="button"
              aria-pressed={f === floor}
              onClick={() => chooseFloor(f)}
              className={`${control} ${f === floor ? "border-brand bg-brand text-white" : idle}`}
            >
              {f}층
            </button>
          ))}
        </div>

        {status !== "failed" && (
          <div className={`flex gap-1 ${view === "3d" ? "absolute bottom-0 right-0" : "mt-3 justify-end"}`}>
            {view === "3d" && (
              <>
                <button type="button" aria-label="건물을 왼쪽으로 돌리기" onClick={() => scene.current?.rotate(-TURN)} className={`${control} ${idle}`}>
                  <svg viewBox="0 0 20 20" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden>
                    <path d="M4 10a6 6 0 1 0 2-4.5M4 3v3.5h3.5" />
                  </svg>
                </button>
                <button type="button" aria-label="건물을 오른쪽으로 돌리기" onClick={() => scene.current?.rotate(TURN)} className={`${control} ${idle}`}>
                  <svg viewBox="0 0 20 20" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden>
                    <path d="M16 10a6 6 0 1 1-2-4.5M16 3v3.5h-3.5" />
                  </svg>
                </button>
              </>
            )}
            <button
              type="button"
              onClick={() => {
                if (view === "plan") setStatus("loading");
                setView(view === "3d" ? "plan" : "3d");
              }}
              className={`${control} ${idle}`}
            >
              {view === "3d" ? "평면으로 보기" : "3D로 보기"}
            </button>
          </div>
        )}
      </div>

      <div className="flex flex-col gap-2">
        <BoardTable room={room} />
        <figcaption className="text-sm text-slate-600">
          층을 고르고 방을 눌러 보세요. 끌면 건물이 돌아갑니다. 초록은 사진이 있는 방이고, 숫자는 사진 수입니다. 예시 현장입니다.
        </figcaption>
      </div>
    </figure>
  );
}
