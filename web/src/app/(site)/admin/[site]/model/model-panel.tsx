"use client";

import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import { buttonClass, inputClass } from "@/components/auth-card";
import {
  buildingCodeProblem,
  DAILY_MODEL_LIMIT,
  modelFileProblem,
  STATUS_LABEL,
  type ModelRow,
} from "@/lib/models";
import { createClient } from "@/lib/supabase/client";

const dateText = new Intl.DateTimeFormat("ko-KR", {
  timeZone: "Asia/Seoul",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

/** 한 모델의 기록을 고친다. 새 모델이 3D 보기에 쓰이면 나머지는 내려간다 (서버 트리거와 같음) */
const withChange = (list: ModelRow[], id: string, change: Partial<ModelRow>) =>
  list.map((m) => (m.id === id ? { ...m, ...change } : change.active ? { ...m, active: false } : m));

type Started = { id: string; uploadKey: string; urls: string[]; partSize: number };
type Progress = { sent: number; total: number } | { finishing: true };

/** 조각 하나를 서명 주소로 직접 PUT. 진행률을 보려고 fetch 대신 XMLHttpRequest */
function putPart(url: string, body: Blob, onProgress: (loaded: number) => void) {
  return new Promise<void>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", url);
    xhr.upload.onprogress = (e) => onProgress(e.loaded);
    xhr.onload = () => (xhr.status >= 200 && xhr.status < 300 ? resolve() : reject(new Error(`HTTP ${xhr.status}`)));
    xhr.onerror = () => reject(new Error("연결이 끊겼습니다"));
    xhr.send(body);
  });
}

async function putWithRetry(url: string, body: Blob, onProgress: (loaded: number) => void) {
  for (let attempt = 1; ; attempt++) {
    try {
      return await putPart(url, body, onProgress);
    } catch (e) {
      if (attempt >= 3) throw e;
      onProgress(0);
      await new Promise((r) => setTimeout(r, 2000 * attempt));
    }
  }
}

/** 모델 올리기 (V-07, 데이터 형식 15장) — 서명 주소 받기 → 브라우저가 직접 올리기 → 변환 → 10초마다 상태 */
export function ModelPanel({
  siteId,
  siteCode,
  initialModels,
  buildings,
  defaultBuilding,
  today: initialToday,
}: {
  siteId: string;
  siteCode: string;
  initialModels: ModelRow[];
  buildings: string[];
  defaultBuilding: string;
  today: number;
}) {
  const [models, setModels] = useState(initialModels);
  const [today, setToday] = useState(initialToday);
  const [file, setFile] = useState<File | null>(null);
  const [building, setBuilding] = useState(defaultBuilding);
  const [progress, setProgress] = useState<Progress | null>(null);
  const [uploadingId, setUploadingId] = useState<string | null>(null);
  const [error, setError] = useState<{ message: string; planLimit?: boolean } | null>(null);
  const base = `/admin/${encodeURIComponent(siteCode)}`;
  const active = models.find((m) => m.active);
  const limitReached = today >= DAILY_MODEL_LIMIT;

  // 변환 중인 모델은 10초마다 서버에 묻는다. 서버가 Autodesk 상태를 읽어 기록을 고친다 (화면을 닫았다 열어도 이어짐)
  const pollIds = models
    .filter((m) => m.status === "translating" || (m.status === "uploading" && m.id !== uploadingId))
    .map((m) => m.id)
    .join(",");
  useEffect(() => {
    if (!pollIds) return;
    const tick = async () => {
      for (const id of pollIds.split(",")) {
        const res = await fetch(`/api/models/${id}`, { cache: "no-store" }).catch(() => null);
        if (!res?.ok) continue;
        const row = (await res.json()) as ModelRow;
        setModels((list) => withChange(list, id, row));
      }
    };
    const first = setTimeout(tick, 1000);
    const timer = setInterval(tick, 10_000);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
    };
  }, [pollIds]);

  // 올리는 동안 화면을 닫으면 끊긴다
  useEffect(() => {
    if (!uploadingId) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [uploadingId]);

  async function upload(event: FormEvent) {
    event.preventDefault();
    if (!file) return;
    const problem = modelFileProblem(file.name, file.size) || buildingCodeProblem(building);
    if (problem) {
      setError({ message: problem });
      return;
    }
    setError(null);
    setProgress({ sent: 0, total: file.size });

    const res = await fetch("/api/models", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ siteId, name: file.name, size: file.size, building: building.trim() }),
    }).catch(() => null);
    const started = (await res?.json().catch(() => null)) as (Started & { error?: string; planLimit?: boolean }) | null;
    if (!res?.ok || !started) {
      setProgress(null);
      setError({ message: started?.error ?? "서버에 연결하지 못했습니다", planLimit: started?.planLimit });
      return;
    }
    setUploadingId(started.id);
    setToday((n) => n + 1);
    setModels((list) => [
      {
        id: started.id,
        name: file.name,
        default_building_code: building.trim(),
        status: "uploading",
        progress: 0,
        error: null,
        active: false,
        spaces_registered_at: null,
        created_at: new Date().toISOString(),
      },
      ...list,
    ]);

    try {
      for (let i = 0; i < started.urls.length; i++) {
        const from = i * started.partSize;
        await putWithRetry(started.urls[i], file.slice(from, from + started.partSize), (loaded) =>
          setProgress({ sent: from + loaded, total: file.size }),
        );
      }
      setProgress({ finishing: true });
      const done = await fetch(`/api/models/${started.id}/complete`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ uploadKey: started.uploadKey }),
      });
      if (!done.ok) throw new Error(((await done.json().catch(() => null)) as { error?: string } | null)?.error ?? `HTTP ${done.status}`);
      setModels((list) => withChange(list, started.id, { status: "translating", progress: 0 }));
      setFile(null);
    } catch (e) {
      const message = `올리기 실패: ${(e as Error).message}`;
      await createClient().from("models").update({ status: "failed", error: message }).eq("id", started.id);
      setModels((list) => withChange(list, started.id, { status: "failed", error: message }));
      setError({ message });
    } finally {
      setUploadingId(null);
      setProgress(null);
    }
  }

  return (
    <div className="flex flex-col gap-8">
      <p className="text-sm text-slate-600">
        ① Revit에서 <b>모델 준비</b> → ② 여기서 <b>모델 올리기</b> (변환 10 ~ 20분) → ③{" "}
        <Link href={`${base}/spaces`} className="text-brand underline">
          공간 자동 등록
        </Link>{" "}
        → ④{" "}
        <Link href={`${base}/qr`} className="text-brand underline">
          QR 출력
        </Link>
      </p>

      {active ? (
        <section className="flex flex-col gap-2 rounded-xl border border-emerald-300 bg-emerald-50 p-5 text-sm text-emerald-900">
          <p>
            지금 3D 보기에 쓰는 모델: <b>{active.name}</b> ({dateText.format(new Date(active.created_at))} 올림)
          </p>
          <div className="flex flex-wrap gap-4 font-semibold">
            <Link href={`/view/${encodeURIComponent(siteCode)}`} className="underline">
              3D 보기 열기
            </Link>
            <Link href={`${base}/spaces${active.spaces_registered_at ? "" : "?auto=1"}`} className="underline">
              {active.spaces_registered_at ? "공간 다시 등록" : "공간 자동 등록 →"}
            </Link>
          </div>
        </section>
      ) : (
        <p className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm text-slate-600">
          아직 3D 보기에 쓰는 모델이 없습니다. 아래에서 올리세요.
        </p>
      )}

      <form onSubmit={upload} className="flex flex-col gap-4 rounded-xl border border-slate-200 p-5">
        <h2 className="text-lg font-semibold">새 모델 올리기</h2>
        <label className="flex flex-col gap-1 text-sm">
          <span className="font-semibold">Revit 모델 (.rvt)</span>
          <input
            type="file"
            accept=".rvt"
            disabled={!!progress}
            onChange={(e) => {
              setFile(e.target.files?.[0] ?? null);
              setError(null);
            }}
            className="text-sm"
          />
          {file && (
            <span className="text-slate-500">
              {file.name} · {(file.size / 1024 ** 2).toFixed(1)}MB
            </span>
          )}
        </label>
        <label className="flex flex-col gap-1 text-sm">
          <span className="font-semibold">기본 동</span>
          <input
            value={building}
            onChange={(e) => setBuilding(e.target.value)}
            list="model-buildings"
            disabled={!!progress}
            placeholder="예: 101"
            className={`${inputClass} max-w-xs`}
          />
          <datalist id="model-buildings">
            {buildings.map((b) => (
              <option key={b} value={b} />
            ))}
          </datalist>
          <span className="text-slate-500">
            Room에 <code>현장사진_동</code>이 비어 있으면 이 동으로 봅니다. Revit <b>프로젝트 정보 › 건물 이름</b>과 같게 넣으세요
          </span>
        </label>
        <p className="text-xs text-slate-500">
          파일은 Autodesk 클라우드에 저장되어 3D로 변환됩니다. 공유가 제한된 도면은 올리지 마세요. 무료 등급은 현장마다 하루{" "}
          {DAILY_MODEL_LIMIT}번 — 오늘 {Math.min(today, DAILY_MODEL_LIMIT)}번 올림
        </p>

        {progress && <UploadProgress progress={progress} />}
        {error && (
          <p className="text-sm text-red-600">
            {error.message}
            {error.planLimit && (
              <>
                {" "}
                <Link href="/pricing" className="underline">
                  요금제 보기
                </Link>
              </>
            )}
          </p>
        )}
        <button type="submit" disabled={!file || !!progress || limitReached} className={`${buttonClass} max-w-xs`}>
          {progress ? "올리는 중…" : limitReached ? "오늘은 더 올릴 수 없습니다" : "올리기"}
        </button>
      </form>

      <section className="flex flex-col gap-3">
        <h2 className="text-lg font-semibold">올린 기록</h2>
        {models.length === 0 ? (
          <p className="text-sm text-slate-500">아직 올린 모델이 없습니다</p>
        ) : (
          <ul className="divide-y divide-slate-200 rounded-xl border border-slate-200">
            {models.map((m) => (
              <li key={m.id} className="flex flex-col gap-1 p-4 text-sm">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-semibold">{m.name}</span>
                  <StatusBadge model={m} />
                  {m.active && (
                    <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-xs text-emerald-800">3D 보기에 쓰는 중</span>
                  )}
                </div>
                <p className="text-xs text-slate-500">
                  {dateText.format(new Date(m.created_at))} · 기본 동 {m.default_building_code}
                  {m.spaces_registered_at && ` · 공간 등록 ${dateText.format(new Date(m.spaces_registered_at))}`}
                </p>
                {m.status === "translating" && (
                  <>
                    <Bar percent={m.progress} />
                    <p className="text-xs text-slate-500">
                      Autodesk에서 변환 중입니다. 보통 10 ~ 20분 걸리고, 이 화면을 닫아도 계속됩니다
                    </p>
                  </>
                )}
                {m.status === "failed" && m.error && <p className="text-xs text-red-600">{m.error}</p>}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

function StatusBadge({ model }: { model: ModelRow }) {
  const color = {
    uploading: "bg-sky-100 text-sky-800",
    translating: "bg-amber-100 text-amber-800",
    ready: "bg-slate-100 text-slate-700",
    failed: "bg-red-100 text-red-700",
  }[model.status];
  return (
    <span className={`rounded-full px-2 py-0.5 text-xs ${color}`}>
      {STATUS_LABEL[model.status]}
      {model.status === "translating" && ` ${model.progress}%`}
    </span>
  );
}

function UploadProgress({ progress }: { progress: Progress }) {
  if ("finishing" in progress) return <p className="text-sm text-slate-600">올리기 끝 — 변환을 요청하는 중…</p>;
  const percent = progress.total ? Math.floor((progress.sent / progress.total) * 100) : 0;
  return (
    <div className="flex flex-col gap-1">
      <Bar percent={percent} />
      <p className="text-xs text-slate-500">
        Autodesk 저장소로 올리는 중 {percent}% ({(progress.sent / 1024 ** 2).toFixed(0)} / {(progress.total / 1024 ** 2).toFixed(0)}MB)
        — 끝날 때까지 이 화면을 닫지 마세요
      </p>
    </div>
  );
}

function Bar({ percent }: { percent: number }) {
  return (
    <div className="h-2 w-full max-w-md overflow-hidden rounded-full bg-slate-200">
      <div className="h-full bg-brand transition-all" style={{ width: `${Math.max(2, Math.min(100, percent))}%` }} />
    </div>
  );
}
