"use client";
/* eslint-disable @typescript-eslint/no-explicit-any -- Autodesk 뷰어는 전역 스크립트라 타입이 없다 */

import { useEffect, useRef, useState } from "react";
import { buttonClass } from "@/components/auth-card";
import { masterViewOf, readModelRooms, viewerReady } from "@/lib/aps-viewer";
import { prepareSpaces, type PreparedSpaces } from "@/lib/space-list";
import { SpacePreview } from "./space-upload";

export type ActiveModel = {
  id: string;
  urn: string;
  name: string;
  defaultBuilding: string;
};

/**
 * 공간 자동 등록 (A-01, 데이터 형식 15장, 결정 D-28).
 * 변환된 모델을 이 화면의 3D 뷰어로 열어 Room 을 읽고, 파일 올리기와 같은 미리보기로 넘긴다.
 * 서버 시간 제한 · 비밀키가 필요 없다. 거르기 규칙은 애드인과 같은 prepareSpaces
 */
export function ModelSpaceReader({
  siteId,
  siteCode,
  model,
  autoStart,
}: {
  siteId: string;
  siteCode: string;
  model: ActiveModel;
  autoStart: boolean;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [run, setRun] = useState(autoStart ? 1 : 0); // 누를 때마다 처음부터 다시 읽는다
  const [status, setStatus] = useState(autoStart ? "3D 모델을 여는 중…" : "");
  const [read, setRead] = useState<{ prepared: PreparedSpaces; rooms: number; run: number } | null>(null);

  useEffect(() => {
    if (run === 0) return;
    let viewer: any;
    let cancelled = false;
    viewerReady()
      .then(() => {
        if (cancelled || !box.current) return;
        const Av = window.Autodesk.Viewing;
        viewer = new Av.GuiViewer3D(box.current);
        viewer.start();
        Av.Document.load(
          "urn:" + model.urn,
          async (doc: any) => {
            // 속성만 있으면 되므로 형상이 다 그려질 때까지 기다리지 않는다 (Snowdon 약 5초)
            const tree = new Promise((resolve) => viewer.addEventListener(Av.OBJECT_TREE_CREATED_EVENT, resolve, { once: true }));
            await viewer.loadDocumentNode(doc, masterViewOf(doc));
            await tree;
            if (cancelled) return;
            setStatus("방(Room)을 읽는 중…");
            const rooms = await readModelRooms(viewer);
            if (cancelled) return;
            setRead({ prepared: prepareSpaces(rooms, model.defaultBuilding), rooms: rooms.length, run });
            setStatus("");
          },
          (code: number, message?: string) => !cancelled && setStatus(`3D 모델을 열지 못했습니다 (${code}) ${message ?? ""}`),
        );
      })
      .catch((e: Error) => !cancelled && setStatus(e.message));
    return () => {
      cancelled = true;
      viewer?.finish();
    };
  }, [run, model.urn, model.defaultBuilding]);

  function start() {
    setRead(null);
    setStatus("3D 모델을 여는 중…");
    setRun((n) => n + 1);
  }

  return (
    <div className="flex flex-col gap-4">
      {run === 0 ? (
        <button type="button" onClick={start} className={buttonClass}>
          모델에서 공간 읽기
        </button>
      ) : (
        <>
          <div ref={box} className="relative h-72 overflow-hidden rounded-xl border border-slate-200 bg-slate-100" />
          {status && <p className="text-sm text-slate-600">{status}</p>}
        </>
      )}
      {read && (
        <>
          <SpacePreview
            key={read.run}
            siteId={siteId}
            siteCode={siteCode}
            title={`미리보기 — 모델에서 Room ${read.rooms}개를 읽었습니다`}
            note={`모델: ${model.name} · Room에 동이 비어 있으면 기본 동 ${model.defaultBuilding}`}
            prepared={read.prepared}
            modelId={model.id}
          />
          <button type="button" onClick={start} className="self-start text-sm text-slate-600 underline">
            다시 읽기
          </button>
        </>
      )}
    </div>
  );
}
