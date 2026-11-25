"use client";
/* eslint-disable @typescript-eslint/no-explicit-any -- Autodesk 뷰어는 전역 스크립트(Autodesk · THREE)라 타입이 없다 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { masterViewOf, ROOM_CATEGORY_ID, viewerReady } from "@/lib/aps-viewer";
import { byLevel, GROUP_WIDTH, groupBadges, type Badge, type BadgeGroup } from "@/lib/badge-groups";
import { listenTaps } from "@/lib/taps";
import type { Category } from "@/lib/categories";
import { countByRoom, doneRooms, photosUrl, roomKey, urgentRooms, VIEWER_MESSAGE, type PhotoStat, type ViewFilter } from "@/lib/view-filter";

/** 서버에 등록된 공간 (데이터 형식 2장 spaces) */
export type RoomInfo = { b: string; r: string; name: string; level: string; unit: string };

// 사진 있는 공간의 색 (D-42). 숫자 · 묶음 · 옆 목록도 같은 규칙이다
const OPEN_COLOR = [0.98, 0.8, 0.08]; // 조치 전 — 노랑
const URGENT_COLOR = [0.86, 0.15, 0.15]; // 조치 전 긴급 — 빨강
const DONE_COLOR = [0.02, 0.59, 0.41]; // 조치 완료 — 초록
const toneText = (urgent: boolean, done: boolean) => (urgent ? "text-red-600" : done ? "text-emerald-700" : "text-amber-700");
const PICK_COLOR = [0.11, 0.31, 0.85]; // 고른 공간 — 파랑. 3D 안에서 주황과 가장 잘 구분된다
const BADGE_REACH = 24; // 숫자에서 이만큼(px) 안을 누르면 그 방을 고른 것으로 본다 — 손가락 크기
const MENU_MARGIN = 80; // 층 목록이 화면 밖으로 나가지 않게 가장자리에서 띄운다 (px)
const MENU_ROW = 44;
const MENU_MAX_HEIGHT = 240;
const PHONE_SCREEN = "(max-width: 767px)"; // Tailwind md 미만

type ModelRoom = { dbId: number; b: string; r: string; box: any };
type FloorMenu = { x: number; y: number; items: { level: string; n: number; index: number }[] };

export function ModelViewer({
  siteCode,
  siteName,
  urn,
  defaultBuilding,
  photos,
  rooms,
  categories,
}: {
  siteCode: string;
  siteName: string;
  urn: string;
  defaultBuilding: string;
  photos: PhotoStat[];
  rooms: RoomInfo[];
  categories: readonly Category[];
}) {
  const root = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const viewerRef = useRef<any>(null);
  const levelsRef = useRef<any>(null);
  const [status, setStatus] = useState("3D 모델을 여는 중…");
  const [floors, setFloors] = useState<string[]>([]);
  const [floor, setFloor] = useState<number | null>(null); // null = 전체
  const [floorsOpen, setFloorsOpen] = useState(false); // 폰에서 층 목록 펼침
  const [modelRooms, setModelRooms] = useState<ModelRoom[]>([]);
  const [picked, setPicked] = useState<{ b: string; r: string } | null>(null);
  // 누를 때마다 잠깐 보이는 안내. 같은 문구라도 다시 뜨도록 번호를 붙인다
  const [hint, setHintState] = useState<{ text: string; id: number }>({ text: "", id: 0 });
  const setHint = useCallback((text: string) => setHintState((h) => ({ text, id: h.id + 1 })), []);
  useEffect(() => {
    if (!hint.text) return;
    const t = setTimeout(() => setHintState((h) => (h.id === hint.id ? { ...h, text: "" } : h)), 3000);
    return () => clearTimeout(t);
  }, [hint]);
  // 숫자는 조치가 남은 사진을 뜻한다. 조치 완료되면 사라지고, 상태를 바꾸면 다시 볼 수 있다 (D-42)
  const [filter, setFilter] = useState<ViewFilter>({ cat: "", status: "open", work: "" });
  const [labels, setLabels] = useState<BadgeGroup[]>([]);
  const labelsRef = useRef<BadgeGroup[]>([]); // 누른 곳에서 가까운 숫자를 찾을 때 쓴다
  const [floorMenu, setFloorMenu] = useState<FloorMenu | null>(null);
  const [hovered, setHovered] = useState(""); // 마우스가 올라간 숫자

  const roomInfo = useMemo(() => new Map(rooms.map((r) => [roomKey(r.b, r.r), r])), [rooms]);
  // 공간이 등록된 층만, 건물처럼 위층을 위에 둔다. 등록된 층 이름과 하나도 맞지 않으면 전부 보여준다
  const floorChoices = useMemo(() => {
    const registered = new Set(rooms.map((r) => r.level));
    const all = floors.map((name, index) => ({ name, index }));
    const kept = all.filter((f) => registered.has(f.name));
    return (kept.length > 0 ? kept : all).reverse();
  }, [floors, rooms]);
  const counts = useMemo(() => countByRoom(photos, filter), [photos, filter]);
  const urgent = useMemo(() => urgentRooms(photos, filter), [photos, filter]);
  const done = useMemo(() => doneRooms(photos, filter), [photos, filter]);
  const works = useMemo(() => [...new Set(photos.map((p) => p.w))].sort((a, b) => a.localeCompare(b, "ko")), [photos]);
  const floorName = floor === null ? null : floors[floor];
  const onFloor = useCallback(
    (key: string) => floorName === null || roomInfo.get(key)?.level === floorName,
    [floorName, roomInfo],
  );

  // ---------- 뷰어 열기 (V-01) ----------
  useEffect(() => {
    let viewer: any;
    let cancelled = false;
    viewerReady()
      .then(() => {
        if (cancelled || !box.current) return;
        const Av = window.Autodesk.Viewing;
        // 뷰어의 전체화면 버튼은 기본으로 3D 영역만 키운다. 옆 사진 패널까지 함께 키우도록 바꾼다
        const whole = root.current as any;
        class WholeLayoutScreenMode extends Av.ScreenModeDelegate {
          isModeSupported(mode: number) {
            return mode !== Av.ScreenMode.kFullBrowser;
          }
          getMode() {
            return document.fullscreenElement ? Av.ScreenMode.kFullScreen : Av.ScreenMode.kNormal;
          }
          doScreenModeChange(_from: number, to: number) {
            if (to === Av.ScreenMode.kFullScreen) (whole?.requestFullscreen ?? whole?.webkitRequestFullscreen)?.call(whole);
            else if (document.fullscreenElement) document.exitFullscreen();
          }
        }
        viewer = new Av.GuiViewer3D(box.current, { screenModeDelegate: WholeLayoutScreenMode });
        viewer.start();
        viewerRef.current = viewer;
        Av.Document.load(
          "urn:" + urn,
          async (doc: any) => {
            const node = masterViewOf(doc);
            try {
              await doc.downloadAecModelData(); // 층 목록 (V-02)
            } catch {
              // 층 정보가 없어도 3D는 보인다
            }
            viewer.addEventListener(Av.GEOMETRY_LOADED_EVENT, () => !cancelled && onGeometry(viewer), { once: true });
            await viewer.loadDocumentNode(doc, node);
          },
          (code: number, message?: string) => setStatus(`3D 모델을 열지 못했습니다 (${code}) ${message ?? ""}`),
        );
      })
      .catch((e: Error) => setStatus(e.message));

    async function onGeometry(v: any) {
      if (window.matchMedia(PHONE_SCREEN).matches) keepPhoneTools(v);
      try {
        // 층은 화면 왼쪽 목록으로 고른다. 뷰어의 층 버튼은 만들지 않는다
        const ext = await v.loadExtension("Autodesk.AEC.LevelsExtension", { doNotCreateUI: true });
        levelsRef.current = ext;
        setFloors((ext.floorSelector?.floorData ?? []).map((f: any) => String(f.name)));
      } catch {
        // 층 고르기 없이도 쓸 수 있다
      }
      v.search(
        ROOM_CATEGORY_ID,
        (ids: number[]) =>
          v.model.getBulkProperties(
            ids,
            { propFilter: ["번호", "Number", "현장사진_동", "CategoryId"] },
            (list: any[]) => {
              const found: ModelRoom[] = [];
              for (const item of list) {
                const prop = (...names: string[]) =>
                  item.properties.find((p: any) => names.includes(p.displayName) || names.includes(p.attributeName));
                if (String(prop("CategoryId")?.displayValue) !== ROOM_CATEGORY_ID) continue;
                const number = String(prop("번호", "Number")?.displayValue ?? "").trim();
                if (!number) continue;
                const building = String(prop("현장사진_동")?.displayValue ?? "").trim() || defaultBuilding;
                found.push({ dbId: item.dbId, b: building, r: number, box: boundsOf(v, item.dbId) });
              }
              setModelRooms(found);
              setStatus("");
            },
            () => setStatus("방(Room) 정보를 읽지 못했습니다"),
          ),
        () => setStatus("방(Room)을 찾지 못했습니다"),
        ["CategoryId"],
        { searchHidden: true },
      );
    }

    return () => {
      cancelled = true;
      viewer?.finish();
      viewerRef.current = null;
      levelsRef.current = null;
    };
  }, [urn, defaultBuilding]);

  // ---------- 색칠 · 장수 (V-04, D-29) ----------
  useEffect(() => {
    const v = viewerRef.current;
    if (!v?.model || modelRooms.length === 0) return;
    const THREE = window.THREE;
    v.clearThemingColors(v.model);
    const hide: number[] = [];
    for (const room of modelRooms) {
      const key = roomKey(room.b, room.r);
      const isPicked = picked && picked.b === room.b && picked.r === room.r;
      const color = isPicked
        ? PICK_COLOR
        : (counts.get(key) ?? 0) === 0
          ? null
          : urgent.has(key)
            ? URGENT_COLOR
            : done.has(key)
              ? DONE_COLOR
              : OPEN_COLOR;
      if (color) {
        v.show(room.dbId);
        v.setThemingColor(room.dbId, new THREE.Vector4(color[0], color[1], color[2], 0.85), v.model, true);
      } else hide.push(room.dbId);
    }
    v.hide(hide); // 사진이 없는 방은 상자가 가리지 않게 숨긴다 (누르면 위치로 찾음)
    v.impl.invalidate(true);
  }, [modelRooms, counts, urgent, done, picked]);

  // ---------- 숫자 라벨 — 화면을 돌릴 때마다 위치 다시 계산 ----------
  useEffect(() => {
    const v = viewerRef.current;
    if (!v || modelRooms.length === 0) return;
    const THREE = window.THREE;
    let frame = 0;
    const update = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const { clientWidth, clientHeight } = v.container;
        const next: Badge[] = [];
        for (const room of modelRooms) {
          const key = roomKey(room.b, room.r);
          const n = counts.get(key) ?? 0;
          if (!n || !room.box || !onFloor(key)) continue;
          const p = v.worldToClient(room.box.getCenter(new THREE.Vector3()));
          if (p.x < 0 || p.y < 0 || p.x > clientWidth || p.y > clientHeight) continue;
          next.push({ key, x: p.x, y: p.y, n, urgent: urgent.has(key), done: done.has(key), level: roomInfo.get(key)?.level ?? "" });
        }
        const groups = groupBadges(next);
        labelsRef.current = groups;
        setLabels(groups);
        setFloorMenu(null); // 화면이 움직이면 숫자 위치가 바뀐다
      });
    };
    update();
    v.addEventListener(window.Autodesk.Viewing.CAMERA_CHANGE_EVENT, update);
    return () => {
      cancelAnimationFrame(frame);
      v.removeEventListener(window.Autodesk.Viewing.CAMERA_CHANGE_EVENT, update);
    };
  }, [modelRooms, counts, urgent, done, roomInfo, onFloor]);

  // ---------- 숫자 위에 마우스 — 누를 수 있다는 표시 (PC) · 손가락을 대면 같은 표시 (폰) ----------
  // 숫자는 화면 돌리기를 막지 않도록 그림처럼 얹혀 있어, 마우스 위치로 가까운 숫자를 찾는다.
  // 뷰어가 캔버스에 직접 회전 커서를 지정하므로, 숫자 위에서만 손가락으로 바꾸고 벗어나면 되돌린다
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    let viewerCursor: string | null = null;
    let clearTimer: number | undefined;
    const restore = () => {
      const canvas = viewerRef.current?.canvas;
      if (canvas && viewerCursor !== null && canvas.style.cursor === "pointer") canvas.style.cursor = viewerCursor;
      viewerCursor = null;
    };
    const onMove = (e: MouseEvent) => {
      const rect = el.getBoundingClientRect();
      const badge = badgeAt(labelsRef.current, e.clientX - rect.left, e.clientY - rect.top);
      const canvas = viewerRef.current?.canvas;
      if (badge && canvas && canvas.style.cursor !== "pointer") {
        viewerCursor = canvas.style.cursor;
        canvas.style.cursor = "pointer";
      } else if (!badge) restore();
      setHovered(badge?.key ?? "");
    };
    const onLeave = () => {
      restore();
      setHovered("");
    };
    // 폰에는 마우스가 없다. 숫자에 손가락을 대는 동안 커지고, 떼면 잠깐 뒤 돌아온다
    const onTouchStart = (e: TouchEvent) => {
      window.clearTimeout(clearTimer);
      const t = e.touches[0];
      if (e.touches.length !== 1 || !t) return setHovered("");
      const rect = el.getBoundingClientRect();
      setHovered(badgeAt(labelsRef.current, t.clientX - rect.left, t.clientY - rect.top)?.key ?? "");
    };
    const onTouchEnd = () => {
      window.clearTimeout(clearTimer);
      clearTimer = window.setTimeout(() => setHovered(""), 300);
    };
    const touch = { capture: true, passive: true } as const;
    el.addEventListener("mousemove", onMove);
    el.addEventListener("mouseleave", onLeave);
    el.addEventListener("touchstart", onTouchStart, touch);
    el.addEventListener("touchend", onTouchEnd, touch);
    el.addEventListener("touchcancel", onTouchEnd, touch);
    return () => {
      window.clearTimeout(clearTimer);
      el.removeEventListener("mousemove", onMove);
      el.removeEventListener("mouseleave", onLeave);
      el.removeEventListener("touchstart", onTouchStart, touch);
      el.removeEventListener("touchend", onTouchEnd, touch);
      el.removeEventListener("touchcancel", onTouchEnd, touch);
    };
  }, []);

  // ---------- 방 누르기 (V-03) — 숨긴 방은 누른 지점이 들어 있는 방(가장 작은 것)으로 찾는다 ----------
  // PC는 click, 폰은 손가락 "톡"(listenTaps)으로 받는다. 뷰어가 폰의 터치를 막아 click 이 오지 않기 때문이다 (D-34 보완)
  useEffect(() => {
    const el = box.current;
    const v = viewerRef.current;
    if (!el || !v || modelRooms.length === 0) return;
    const byDbId = new Map(modelRooms.map((m) => [m.dbId, m]));
    const pickAt = (target: EventTarget | null, clientX: number, clientY: number) => {
      // 도구 막대 · 층 목록 같은 뷰어 위 버튼을 누른 것은 방 찾기가 아니다
      if (target instanceof Element && target.closest(".adsk-toolbar, button")) return;
      const rect = el.getBoundingClientRect();
      const x = clientX - rect.left;
      const y = clientY - rect.top;
      const pick = (b: string, r: string) => {
        setHintState((h) => ({ ...h, text: "" }));
        setPicked({ b, r });
      };
      setFloorMenu(null);
      // 숫자는 화면에 얹혀 있어 직접 누르지 못한다. 누른 곳에서 가장 가까운 숫자나 묶음을 찾는다
      const badge = badgeAt(labelsRef.current, x, y);
      if (badge?.rooms.length === 1) {
        const [b, r] = badge.key.split("\u0000");
        pick(b, r);
        return;
      }
      if (badge) {
        const levels = byLevel(badge.rooms);
        if (floorName === null && levels.length > 1) {
          // 층이 섞인 묶음은 확대해도 겹친다 — 층을 고르게 한다
          const height = Math.min(levels.length * MENU_ROW + 8, MENU_MAX_HEIGHT);
          setFloorMenu({
            x: Math.min(Math.max(badge.x, MENU_MARGIN), rect.width - MENU_MARGIN),
            y: Math.max(8, Math.min(badge.y, rect.height - height - 8)),
            items: levels
              .map((l) => ({ ...l, index: floors.indexOf(l.level) }))
              .filter((l) => l.index >= 0)
              .sort((a, c) => c.index - a.index),
          });
        } else {
          zoomInto(v, modelRooms, new Set(badge.rooms.map((r) => r.key)));
        }
        return;
      }
      // 빈 하늘 · 건물 밖처럼 아무것도 맞지 않으면 null
      const hit = v.clientToWorld(x, y, true);
      const direct = hit && byDbId.get(hit.dbId);
      // 층을 고르면 보 · 천장을 눌러도 아래의 방을 찾도록 평면 위치만 본다
      const contains = floorName === null ? containsWithLift : insidePlan;
      const room =
        direct ??
        (hit
          ? modelRooms
              .filter((m) => m.box && contains(m.box, hit.point) && onFloor(roomKey(m.b, m.r)))
              .sort((a, b) => volume(a.box) - volume(b.box))[0]
          : undefined);
      if (!room) {
        setHint("방을 찾지 못했습니다\n층을 고른 뒤 방 안쪽 바닥을 눌러 보세요");
        return;
      }
      pick(room.b, room.r);
    };
    // 터치로 이미 처리했는데 브라우저가 click 을 또 보내면(안드로이드 등) 두 번 처리하지 않는다
    let lastTap = -Infinity;
    const onClick = (e: MouseEvent) => {
      if (performance.now() - lastTap < 800) return;
      pickAt(e.target, e.clientX, e.clientY);
    };
    const stopTaps = listenTaps(el, (target, clientX, clientY) => {
      lastTap = performance.now();
      pickAt(target, clientX, clientY);
    });
    el.addEventListener("click", onClick);
    return () => {
      stopTaps();
      el.removeEventListener("click", onClick);
    };
  }, [modelRooms, floors, floorName, onFloor, setHint]);

  function pickFloor(i: number | null) {
    const ext = levelsRef.current;
    try {
      ext?.floorSelector?.selectFloor(i ?? undefined, true);
      setFloor(i);
      // 고른 층이 화면에 꽉 차야 폰에서 방을 누르기 쉽다. 전체로 돌아가면 건물 전체를 맞춘다
      const name = i === null ? null : floors[i];
      const onIt = modelRooms.filter((m) => roomInfo.get(roomKey(m.b, m.r))?.level === name).map((m) => m.dbId);
      viewerRef.current?.fitToView(onIt.length > 0 ? onIt : undefined);
    } catch {
      setHint("층을 바꾸지 못했습니다");
    }
  }

  function focus(b: string, r: string) {
    setPicked({ b, r });
    const room = modelRooms.find((m) => m.b === b && m.r === r);
    if (room) viewerRef.current?.fitToView([room.dbId]);
  }

  const withPhotos = [...counts]
    .filter(([key]) => onFloor(key))
    .map(([key, n]) => ({ key, n, info: roomInfo.get(key) }))
    .sort((a, b) => b.n - a.n);
  const total = [...counts.values()].reduce((a, b) => a + b, 0);
  const pickedInfo = picked && roomInfo.get(roomKey(picked.b, picked.r));

  return (
    // 전체화면이면 위쪽 사이트 줄 없이 화면 전체를 쓴다
    <div ref={root} className="flex h-[calc(100dvh-3.5rem)] flex-col bg-white [&:fullscreen]:h-dvh">
      {/* 볼 사진 고르기 (V-09) */}
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 px-4 py-2 text-sm">
        <span className="font-semibold">{siteName}</span>
        <span className="text-slate-400">|</span>
        <span className="text-slate-500">볼 사진</span>
        {(["", ...categories] as const).map((c) => (
          <button
            key={c}
            type="button"
            onClick={() => setFilter({ ...filter, cat: c })}
            className={`rounded-full border px-3 py-0.5 ${
              filter.cat === c ? "border-brand bg-brand text-white" : "border-slate-300 hover:bg-slate-50"
            }`}
          >
            {c || "전체"}
          </button>
        ))}
        <select
          value={filter.status}
          onChange={(e) => setFilter({ ...filter, status: e.target.value as ViewFilter["status"] })}
          className="rounded-lg border border-slate-300 px-2 py-0.5"
        >
          <option value="">상태 전체</option>
          <option value="open">조치 전</option>
          <option value="resolved">조치 완료</option>
        </select>
        <select
          value={filter.work}
          onChange={(e) => setFilter({ ...filter, work: e.target.value })}
          className="rounded-lg border border-slate-300 px-2 py-0.5"
        >
          <option value="">공종 전체</option>
          {works.map((w) => (
            <option key={w} value={w}>
              {w}
            </option>
          ))}
        </select>
        <span className="text-xs text-slate-500">
          {filter.status === "open" ? "조치 전 사진" : "사진"} {total}장 · 공간 {counts.size}곳
        </span>
      </div>

      <div className="relative flex min-h-0 flex-1 flex-col md:flex-row">
        <div className="relative min-h-[55vh] flex-1 md:min-h-0">
          <div ref={box} className="absolute inset-0" />

          {/* 층 고르기 (V-02). 폰에서는 모델을 가리지 않게 접어 둔다 */}
          {floorChoices.length > 0 && (
            <div className="absolute left-2 top-2 z-10 flex max-h-[70%] flex-col gap-1 rounded-lg bg-white/90 p-1.5 text-xs shadow">
              <button
                type="button"
                aria-expanded={floorsOpen}
                onClick={() => setFloorsOpen(!floorsOpen)}
                className="min-h-11 rounded px-2 text-left font-semibold md:hidden"
              >
                {floorName ?? "전체 층"} <span aria-hidden>{floorsOpen ? "▲" : "▼"}</span>
              </button>
              <div className={`${floorsOpen ? "flex" : "hidden"} min-h-0 flex-col gap-1 overflow-y-auto md:flex`}>
                <span className="hidden px-1 font-semibold text-slate-500 md:inline">층</span>
                {[{ name: "전체", index: null }, ...floorChoices].map(({ name, index }) => (
                  <button
                    key={index ?? "all"}
                    type="button"
                    onClick={() => {
                      pickFloor(index);
                      setFloorsOpen(false);
                    }}
                    className={`min-h-11 rounded px-2 text-left md:min-h-0 md:py-1 ${floor === index ? "bg-brand text-white" : "hover:bg-slate-100"}`}
                  >
                    {name}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* 사진 수 (V-04) */}
          <div className="pointer-events-none absolute inset-0 z-10 overflow-hidden">
            {labels.map((l) => (
              <span
                key={l.key}
                style={{ left: l.x, top: l.y }}
                className={`absolute -translate-x-1/2 -translate-y-1/2 whitespace-nowrap px-1.5 text-xs font-bold shadow transition-transform ${
                  l.rooms.length > 1 ? "rounded border border-white py-0.5" : "rounded-full"
                } ${l.urgent ? "bg-red-600 text-white" : l.done ? "bg-emerald-600 text-white" : "bg-yellow-400 text-slate-900"} ${
                  l.key === hovered ? "z-10 scale-125 ring-2 ring-white" : ""
                }`}
              >
                {l.rooms.length > 1 ? `${l.rooms.length}곳 · ${l.n}장` : l.n}
              </span>
            ))}
          </div>

          {/* 여러 층이 섞인 묶음을 누르면 층을 고른다 */}
          {floorMenu && (
            <div
              style={{ left: floorMenu.x, top: floorMenu.y }}
              className="absolute z-20 flex max-h-60 w-36 -translate-x-1/2 flex-col overflow-y-auto rounded-lg bg-white p-1 text-sm shadow-lg"
            >
              {floorMenu.items.map((item) => (
                <button
                  key={item.level}
                  type="button"
                  onClick={() => {
                    setFloorMenu(null);
                    pickFloor(item.index);
                  }}
                  className="flex min-h-11 items-center justify-between gap-2 rounded px-2 text-left hover:bg-slate-100"
                >
                  <span className="truncate">{item.level}</span>
                  <span className="font-semibold text-amber-700">{item.n}장</span>
                </button>
              ))}
            </div>
          )}

          {/* 위쪽 가운데 — 아래의 Autodesk 도구 막대와 겹치지 않게. 폰에서는 접은 층 버튼 아래 */}
          {(status || hint.text) && (
            <div className="pointer-events-none absolute inset-x-2 top-16 z-20 flex justify-center md:top-3">
              <p
                key={status || hint.id}
                className="whitespace-pre-line rounded-lg bg-slate-900/85 px-3 py-1.5 text-center text-sm text-white shadow"
              >
                {status || hint.text}
              </p>
            </div>
          )}
        </div>

        {/* 옆 패널 — 사진 화면 (V-03, P-01 ~ P-07). Revit 패널과 같은 화면 (D-24). 주소가 바뀌면 새 패널이라 넓힘도 풀린다 */}
        {picked ? (
          <PhotoPanel
            key={photosUrl(siteCode, picked.b, picked.r, filter)}
            url={photosUrl(siteCode, picked.b, picked.r, filter)}
            title={pickedInfo ? `${picked.b}동 ${pickedInfo.unit ? `${pickedInfo.unit}호 ` : ""}${pickedInfo.name}` : `${picked.b}동 ${picked.r}`}
            onBack={() => setPicked(null)}
          />
        ) : (
          <aside className={PANEL}>
            <div className="flex flex-col gap-3 overflow-y-auto p-4 text-sm">
              <p className="text-slate-600">층을 고르고 방을 누르면 여기에 그 방의 사진이 열립니다.</p>
              <h2 className="font-semibold">
                {filter.status === "open" ? "조치 전 사진이 있는 공간" : "사진 있는 공간"}
                {floorName ? ` (${floorName})` : ""} {withPhotos.length}곳
              </h2>
              {withPhotos.length === 0 ? (
                <p className="text-slate-500">조건에 맞는 사진이 아직 없습니다</p>
              ) : (
                <ul className="divide-y divide-slate-200 rounded-xl border border-slate-200">
                  {withPhotos.map(({ key, n, info }) => {
                    const [b, r] = key.split("\u0000");
                    return (
                      <li key={key}>
                        <button type="button" onClick={() => focus(b, r)} className="flex w-full justify-between px-3 py-2 text-left hover:bg-slate-50">
                          <span>{info ? `${b}동 ${info.level} ${info.unit ? `${info.unit}호 ` : ""}${info.name}` : `${b}동 ${r}`}</span>
                          <span className={`font-semibold ${toneText(urgent.has(key), done.has(key))}`}>{n}</span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </aside>
        )}
      </div>
    </div>
  );
}

const PANEL = "flex min-h-[50vh] w-full flex-col border-t border-slate-200 md:min-h-0 md:w-[380px] md:border-l md:border-t-0";

/** 사진 화면을 띄운 옆 패널. 그 안에서 사진을 크게 보면 3D 화면 전체를 덮도록 넓힌다 (D-43) */
function PhotoPanel({ url, title, onBack }: { url: string; title: string; onBack: () => void }) {
  const panel = useRef<HTMLElement>(null);
  const frame = useRef<HTMLIFrameElement>(null);
  const [wide, setWide] = useState(false);

  // 폰에서는 사진 패널이 3D 아래에 있어 방을 눌러도 사진이 화면 밖이다. 패널이 보이게 내린다
  useEffect(() => {
    if (!window.matchMedia(PHONE_SCREEN).matches) return;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    panel.current?.scrollIntoView({ behavior: still ? "auto" : "smooth", block: "nearest" });
  }, []);

  useEffect(() => {
    const onMessage = (e: MessageEvent) => {
      if (e.source !== frame.current?.contentWindow || e.data?.type !== VIEWER_MESSAGE) return;
      setWide(Boolean(e.data.open));
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, []);

  return (
    <aside ref={panel} className={wide ? "absolute inset-0 z-30 flex flex-col bg-white" : PANEL}>
      <div className="flex items-center justify-between gap-2 border-b border-slate-200 px-3 py-1.5 text-xs text-slate-500">
        <span className="truncate">{title}</span>
        <button type="button" onClick={onBack} className="shrink-0 underline">
          목록으로
        </button>
      </div>
      <iframe ref={frame} src={url} title="사진 화면" allow="fullscreen" className="min-h-0 w-full flex-1" />
    </aside>
  );
}

/** 그 자리를 누르면 고를 숫자나 묶음. 손가락 크기 안에서 가장 가까운 것. 묶음은 글자가 있어 옆으로 넓다 */
function badgeAt(labels: BadgeGroup[], x: number, y: number) {
  return labels
    .filter((l) => Math.abs(l.y - y) <= BADGE_REACH && Math.abs(l.x - x) <= (l.rooms.length > 1 ? GROUP_WIDTH / 2 + 8 : BADGE_REACH))
    .sort((a, c) => Math.hypot(a.x - x, a.y - y) - Math.hypot(c.x - x, c.y - y))[0];
}

/** 폰에서는 도구 막대가 모델을 가린다. 측정 · 속성 같은 PC 작업 버튼을 숨기고 전체화면만 남긴다 */
function keepPhoneTools(v: any) {
  v.toolbar?.getControl("navTools")?.setVisible(false);
  v.toolbar?.getControl("modelTools")?.setVisible(false);
  const settings = v.toolbar?.getControl("settingsTools");
  for (let i = 0; i < (settings?.getNumberOfControls() ?? 0); i++) {
    const id = settings.getControlId(i);
    if (id !== "toolbar-fullscreenTool") settings.getControl(id).setVisible(false);
  }
}

/** 그 방들의 가운데로 2배 확대한다. 방 크기와 상관없이 누를 때마다 커져서 묶음이 언젠가는 풀린다 */
function zoomInto(v: any, modelRooms: ModelRoom[], keys: Set<string>) {
  const THREE = window.THREE;
  const centers = modelRooms
    .filter((m) => m.box && keys.has(roomKey(m.b, m.r)))
    .map((m) => m.box.getCenter(new THREE.Vector3()));
  if (centers.length === 0) return;
  const center = centers.reduce((sum, p) => sum.add(p), new THREE.Vector3()).divideScalar(centers.length);
  const away = v.navigation.getPosition().clone().sub(v.navigation.getTarget()).multiplyScalar(0.5);
  v.navigation.setView(center.clone().add(away), center);
}

/** 방의 3D 범위 (조각들의 합) */
function boundsOf(v: any, dbId: number) {
  const THREE = window.THREE;
  const tree = v.model.getInstanceTree();
  const frags = v.model.getFragmentList();
  if (!tree || !frags) return null;
  const all = new THREE.Box3();
  const one = new THREE.Box3();
  tree.enumNodeFragments(
    dbId,
    (fragId: number) => {
      frags.getWorldBounds(fragId, one);
      all.union(one);
    },
    true,
  );
  return all.isEmpty() ? null : all;
}

// 바닥을 누르면 점이 방 범위 바로 아래일 수 있어 조금 띄워서 본다 (애드인 RoomResolver 와 같은 생각)
function containsWithLift(b: any, p: any) {
  const lift = (b.max.z - b.min.z) * 0.05;
  return p.x >= b.min.x && p.x <= b.max.x && p.y >= b.min.y && p.y <= b.max.y && p.z + lift >= b.min.z && p.z <= b.max.z;
}

const insidePlan = (b: any, p: any) => p.x >= b.min.x && p.x <= b.max.x && p.y >= b.min.y && p.y <= b.max.y;

const volume = (b: any) => (b.max.x - b.min.x) * (b.max.y - b.min.y) * (b.max.z - b.min.z);
