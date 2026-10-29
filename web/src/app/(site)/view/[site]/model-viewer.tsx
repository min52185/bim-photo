"use client";
/* eslint-disable @typescript-eslint/no-explicit-any -- Autodesk 뷰어는 전역 스크립트(Autodesk · THREE)라 타입이 없다 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { countByRoom, photosUrl, roomKey, type PhotoStat, type ViewFilter } from "@/lib/view-filter";

/** 서버에 등록된 공간 (데이터 형식 2장 spaces) */
export type RoomInfo = { b: string; r: string; name: string; level: string; unit: string };

// 3D 보기 미리 확인(tools/aps/viewer-check.html)에서 확인한 설정 그대로 (데이터 형식 13장)
const VIEWER = "https://developer.api.autodesk.com/modelderivative/v2/viewers/7.*";
const ROOM_CATEGORY_ID = "-2000160"; // OST_Rooms — 카테고리 이름은 언어마다 달라 번호로 찾는다
const PHOTO_COLOR = [0.98, 0.45, 0.09]; // 사진 있는 공간 — 주황
const PICK_COLOR = [0.11, 0.31, 0.85]; // 고른 공간 — 파랑 (--color-brand)

declare global {
  interface Window {
    Autodesk?: any;
    THREE?: any;
  }
}

// 뷰어 스크립트는 한 번만 불러오고 한 번만 초기화한다 (개발 모드에서 화면이 두 번 그려져도)
let ready: Promise<void> | null = null;
function viewerReady() {
  ready ??= new Promise<void>((resolve, reject) => {
    const css = document.createElement("link");
    css.rel = "stylesheet";
    css.href = `${VIEWER}/style.min.css`;
    document.head.appendChild(css);
    const js = document.createElement("script");
    js.src = `${VIEWER}/viewer3D.min.js`;
    js.onerror = () => reject(new Error("Autodesk 뷰어를 불러오지 못했습니다. 인터넷 연결을 확인하세요"));
    js.onload = () =>
      window.Autodesk.Viewing.Initializer(
        {
          env: "AutodeskProduction2",
          api: "streamingV2",
          // 비밀키는 서버에만 — 브라우저는 로그인한 상태로 보기 전용 토큰만 받는다 (V-06)
          getAccessToken: (done: (token: string, expires: number) => void) =>
            fetch("/api/aps/token")
              .then((r) => r.json())
              .then((t) => done(t.access_token, t.expires_in)),
        },
        () => resolve(),
      );
    document.head.appendChild(js);
  });
  return ready;
}

type ModelRoom = { dbId: number; b: string; r: string; box: any };
type Label = { key: string; x: number; y: number; n: number };

const CATEGORIES = [
  { value: "", label: "전체" },
  { value: "시공", label: "시공" },
  { value: "안전", label: "안전" },
  { value: "품질", label: "품질" },
] as const;

export function ModelViewer({
  siteCode,
  siteName,
  urn,
  defaultBuilding,
  photos,
  rooms,
}: {
  siteCode: string;
  siteName: string;
  urn: string;
  defaultBuilding: string;
  photos: PhotoStat[];
  rooms: RoomInfo[];
}) {
  const root = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const viewerRef = useRef<any>(null);
  const levelsRef = useRef<any>(null);
  const [status, setStatus] = useState("3D 모델을 여는 중…");
  const [floors, setFloors] = useState<string[]>([]);
  const [floor, setFloor] = useState<number | null>(null); // null = 전체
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
  const [filter, setFilter] = useState<ViewFilter>({ cat: "", status: "", work: "" });
  const [labels, setLabels] = useState<Label[]>([]);

  const roomInfo = useMemo(() => new Map(rooms.map((r) => [roomKey(r.b, r.r), r])), [rooms]);
  const counts = useMemo(() => countByRoom(photos, filter), [photos, filter]);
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
            // master view = Revit 공정별 전체 3D. Room이 들어 있다. 보조 공정("Legends")보다 실제 공정을 고름
            const views = doc.getRoot().search({ type: "geometry", role: "3d" });
            const masters = views.filter((v: any) => v.isMasterView());
            const node = masters.find((v: any) => !/legend/i.test(v.data.name)) ?? masters[0] ?? views[0];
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
      try {
        const ext = await v.loadExtension("Autodesk.AEC.LevelsExtension", { doNotCreateUI: false });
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
      const color = isPicked ? PICK_COLOR : (counts.get(key) ?? 0) > 0 ? PHOTO_COLOR : null;
      if (color) {
        v.show(room.dbId);
        v.setThemingColor(room.dbId, new THREE.Vector4(color[0], color[1], color[2], 0.85), v.model, true);
      } else hide.push(room.dbId);
    }
    v.hide(hide); // 사진이 없는 방은 상자가 가리지 않게 숨긴다 (누르면 위치로 찾음)
    v.impl.invalidate(true);
  }, [modelRooms, counts, picked]);

  // ---------- 숫자 라벨 — 화면을 돌릴 때마다 위치 다시 계산 ----------
  useEffect(() => {
    const v = viewerRef.current;
    if (!v || modelRooms.length === 0) return;
    const THREE = window.THREE;
    let frame = 0;
    const update = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const next: Label[] = [];
        for (const room of modelRooms) {
          const key = roomKey(room.b, room.r);
          const n = counts.get(key) ?? 0;
          if (!n || !room.box || !onFloor(key)) continue;
          const p = v.worldToClient(room.box.getCenter(new THREE.Vector3()));
          next.push({ key, x: p.x, y: p.y, n });
        }
        setLabels(next);
      });
    };
    update();
    v.addEventListener(window.Autodesk.Viewing.CAMERA_CHANGE_EVENT, update);
    return () => {
      cancelAnimationFrame(frame);
      v.removeEventListener(window.Autodesk.Viewing.CAMERA_CHANGE_EVENT, update);
    };
  }, [modelRooms, counts, onFloor]);

  // ---------- 방 누르기 (V-03) — 숨긴 방은 누른 지점이 들어 있는 방(가장 작은 것)으로 찾는다 ----------
  useEffect(() => {
    const el = box.current;
    const v = viewerRef.current;
    if (!el || !v || modelRooms.length === 0) return;
    const byDbId = new Map(modelRooms.map((m) => [m.dbId, m]));
    const onClick = (e: MouseEvent) => {
      // 도구 막대 · 층 목록 같은 뷰어 위 버튼을 누른 것은 방 찾기가 아니다
      if ((e.target as HTMLElement).closest(".adsk-toolbar, button")) return;
      const rect = el.getBoundingClientRect();
      // 빈 하늘 · 건물 밖처럼 아무것도 맞지 않으면 null
      const hit = v.clientToWorld(e.clientX - rect.left, e.clientY - rect.top, true);
      const direct = hit && byDbId.get(hit.dbId);
      const room =
        direct ??
        (hit
          ? modelRooms
              .filter((m) => m.box && containsWithLift(m.box, hit.point) && onFloor(roomKey(m.b, m.r)))
              .sort((a, b) => volume(a.box) - volume(b.box))[0]
          : undefined);
      if (!room) {
        setHint("방을 찾지 못했습니다. 층을 고른 뒤 방 안쪽 바닥을 눌러 보세요");
        return;
      }
      setHintState((h) => ({ ...h, text: "" }));
      setPicked({ b: room.b, r: room.r });
    };
    el.addEventListener("click", onClick);
    return () => el.removeEventListener("click", onClick);
  }, [modelRooms, onFloor, setHint]);

  function pickFloor(i: number | null) {
    const ext = levelsRef.current;
    try {
      ext?.floorSelector?.selectFloor(i ?? undefined, true);
      setFloor(i);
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
        {CATEGORIES.map((c) => (
          <button
            key={c.value}
            type="button"
            onClick={() => setFilter({ ...filter, cat: c.value })}
            className={`rounded-full border px-3 py-0.5 ${
              filter.cat === c.value ? "border-brand bg-brand text-white" : "border-slate-300 hover:bg-slate-50"
            }`}
          >
            {c.label}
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
          사진 {total}장 · 공간 {counts.size}곳{filter.cat && " (그 분류가 섞인 사진 포함)"}
        </span>
      </div>

      <div className="flex min-h-0 flex-1 flex-col md:flex-row">
        <div className="relative min-h-[55vh] flex-1 md:min-h-0">
          <div ref={box} className="absolute inset-0" />

          {/* 층 고르기 (V-02) */}
          {floors.length > 0 && (
            <div className="absolute left-2 top-2 z-10 flex max-h-[70%] flex-col gap-1 overflow-y-auto rounded-lg bg-white/90 p-1.5 text-xs shadow">
              <span className="px-1 font-semibold text-slate-500">층</span>
              {[null, ...floors.map((_, i) => i)].map((i) => (
                <button
                  key={i ?? "all"}
                  type="button"
                  onClick={() => pickFloor(i)}
                  className={`rounded px-2 py-1 text-left ${floor === i ? "bg-brand text-white" : "hover:bg-slate-100"}`}
                >
                  {i === null ? "전체" : floors[i]}
                </button>
              ))}
            </div>
          )}

          {/* 사진 수 (V-04) */}
          <div className="pointer-events-none absolute inset-0 z-10 overflow-hidden">
            {labels.map((l) => (
              <span
                key={l.key}
                style={{ left: l.x, top: l.y }}
                className="absolute -translate-x-1/2 -translate-y-1/2 rounded-full bg-orange-600 px-1.5 text-xs font-bold text-white shadow"
              >
                {l.n}
              </span>
            ))}
          </div>

          {/* 위쪽 가운데 — 아래의 Autodesk 도구 막대와 겹치지 않게 */}
          {(status || hint.text) && (
            <p
              key={status || hint.id}
              className="absolute left-1/2 top-3 z-10 -translate-x-1/2 rounded-lg bg-slate-900/85 px-3 py-1.5 text-sm text-white shadow"
            >
              {status || hint.text}
            </p>
          )}
        </div>

        {/* 옆 패널 — 사진 화면 (V-03, P-01 ~ P-07). Revit 패널과 같은 화면 (D-24) */}
        <aside className="flex min-h-[50vh] w-full flex-col border-t border-slate-200 md:min-h-0 md:w-[380px] md:border-l md:border-t-0">
          {picked ? (
            <>
              <div className="flex items-center justify-between gap-2 border-b border-slate-200 px-3 py-1.5 text-xs text-slate-500">
                <span className="truncate">
                  {pickedInfo ? `${picked.b}동 ${pickedInfo.unit ? `${pickedInfo.unit}호 ` : ""}${pickedInfo.name}` : `${picked.b}동 ${picked.r}`}
                </span>
                <button type="button" onClick={() => setPicked(null)} className="shrink-0 underline">
                  목록으로
                </button>
              </div>
              <iframe
                key={photosUrl(siteCode, picked.b, picked.r, filter)}
                src={photosUrl(siteCode, picked.b, picked.r, filter)}
                title="사진 화면"
                className="min-h-0 w-full flex-1"
              />
            </>
          ) : (
            <div className="flex flex-col gap-3 overflow-y-auto p-4 text-sm">
              <p className="text-slate-600">층을 고르고 방을 누르면 여기에 그 방의 사진이 열립니다.</p>
              <h2 className="font-semibold">
                사진 있는 공간{floorName ? ` (${floorName})` : ""} {withPhotos.length}곳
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
                          <span className="font-semibold text-orange-600">{n}</span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          )}
        </aside>
      </div>
    </div>
  );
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

const volume = (b: any) => (b.max.x - b.min.x) * (b.max.y - b.min.y) * (b.max.z - b.min.z);
