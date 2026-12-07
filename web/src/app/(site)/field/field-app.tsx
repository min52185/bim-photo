"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ChangeEvent } from "react";
import { loadImage, renderPlain, renderWithBoard, type Board } from "@/lib/board";
import { inOrder, TEAMS, type Category } from "@/lib/categories";
import {
  LOCATION_KEY,
  LOCATION_TTL_MS,
  SITE_KEY,
  codeFromQr,
  loadRecentWork,
  rememberWork,
  resolveTag,
  saveLocation,
  saveSiteId,
  type FieldLocation,
} from "@/lib/field-location";
import { ACTION_BUTTON_ON, ACTION_LABEL, ACTION_STATES, type ActionState } from "@/lib/photo-tone";
import { categoriesFor, type Role } from "@/lib/roles";
import { createClient } from "@/lib/supabase/client";
import {
  EMPTY_WORK,
  loadWorkRows,
  sameWork,
  workColumns,
  workFullLabel,
  workLabel,
  type WorkPick,
  type WorkRow,
} from "@/lib/work-types";
import { WorkTypePicker } from "@/components/work-type-picker";
import { QrScanner } from "./qr-scanner";

export type FieldSite = { id: string; code: string; name: string; role: Role };

type Shot = { file: File; takenAt: Date };
type Pending = { id: string; original: Blob; display: Blob; thumb: Blob; takenAt: Date };

/** AI 가 사진을 보고 낸 제안 (W-21, D-51). 상태: 보는 중 · 받음 · 못 씀(키 없음) · 실패 */
type Ai =
  | { state: "idle" | "loading" | "off" | "error" }
  | { state: "ok"; work: WorkRow | null; confidence: "high" | "medium" | "low"; description: string };
const CONFIDENCE_LABEL = { high: "확실", medium: "보통", low: "불확실" } as const;

// ---------- 이 폰에 저장한 값 (현장 · 위치) — 서버 화면과 어긋나지 않게 useSyncExternalStore 로 읽는다 ----------
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((l) => l());
function subscribeStore(cb: () => void) {
  listeners.add(cb);
  window.addEventListener("storage", cb);
  return () => {
    listeners.delete(cb);
    window.removeEventListener("storage", cb);
  };
}
const readRaw = (key: string) => {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
};
function useStored<T>(key: string): T | null {
  const raw = useSyncExternalStore(subscribeStore, () => readRaw(key), () => null);
  return useMemo(() => (raw ? (JSON.parse(raw) as T) : null), [raw]);
}
// 경과 시간 표시용 시계 (15초마다)
const subscribeTick = (cb: () => void) => {
  const t = setInterval(cb, 15_000);
  return () => clearInterval(t);
};
const tick = () => Math.floor(Date.now() / 15_000) * 15_000;

/** 공종 아래의 AI 안내 — 추천을 적용했는지, 적용할 수 있는지, 받지 못했는지 */
function AiWorkHint({
  ai,
  work,
  onUse,
  onRetry,
}: {
  ai: Ai;
  work: WorkPick;
  onUse: (w: WorkRow) => void;
  onRetry: () => void;
}) {
  const box = "mt-2 rounded-lg bg-brand-soft px-3 py-2 text-sm text-slate-700";
  if (ai.state === "loading") return <p className={box}>✨ AI가 사진을 보고 있습니다…</p>;
  if (ai.state === "error")
    return (
      <p className={box}>
        AI 추천을 받지 못했습니다. 직접 고르세요{" "}
        <button type="button" onClick={onRetry} className="text-brand underline">
          다시 보기
        </button>
      </p>
    );
  if (ai.state !== "ok") return null; // 꺼져 있거나(키 없음) 아직 찍기 전이면 아무것도 보이지 않는다
  if (!ai.work) return <p className={box}>AI가 공종을 정하지 못했습니다. 직접 고르세요</p>;
  const level = CONFIDENCE_LABEL[ai.confidence];
  if (sameWork(work, ai.work))
    return (
      <p className={box}>
        ✨ AI 추천 공종입니다 ({level}) — 틀리면 위에서 바꾸세요
      </p>
    );
  const target = ai.work;
  return (
    <p className={box}>
      ✨ AI 추천 ({level}): <b>{workFullLabel(target)}</b>{" "}
      <button type="button" onClick={() => onUse(target)} className="font-semibold text-brand underline">
        이걸로 고르기
      </button>
    </p>
  );
}

/** 현장 웹 (W-02 ~ W-15). 화면 위에 현장 · 위치를 크게, 아래로 촬영 → 분류 · 공종 · 메모 → 올리기 */
export function FieldApp({ sites, author }: { sites: FieldSite[]; author: string }) {
  // 현장 결정 (W-02): 하나면 자동, 여럿이면 고른 것을 기억
  const storedSite = useStored<string>(SITE_KEY);
  const site = sites.find((s) => s.id === storedSite) ?? (sites.length === 1 ? sites[0] : null);

  // 현재 위치 (W-04, W-06): 이 현장의 것이고 30분이 지나지 않았을 때만
  const now = useSyncExternalStore(subscribeTick, tick, () => 0);
  const stored = useStored<FieldLocation>(LOCATION_KEY);
  const expired = Boolean(stored && now && now - stored.scannedAt > LOCATION_TTL_MS);
  const location = stored && site && stored.siteId === site.id && !expired ? stored : null;

  const [scanning, setScanning] = useState(false);
  const [scanError, setScanError] = useState("");
  const [shot, setShot] = useState<Shot | null>(null);
  const [preview, setPreview] = useState("");
  const [chosen, setChosen] = useState<Category[]>([]);
  const [action, setAction] = useState<ActionState>("none"); // 일반 · 조치 필요 · 조치 완료 (D-50)
  const [urgentOn, setUrgentOn] = useState(false);
  const [alert, setAlert] = useState<{ ok: boolean; text: string } | null>(null);
  const [workRows, setWorkRows] = useState<WorkRow[] | null>(null);
  const [recentWork, setRecentWork] = useState<WorkPick[]>([]);
  const [work, setWork] = useState<WorkPick>(EMPTY_WORK);
  const [note, setNote] = useState("");
  const [confirming, setConfirming] = useState(false);
  const [phase, setPhase] = useState<"idle" | "uploading" | "error">("idle");
  const [uploadError, setUploadError] = useState("");
  const [pending, setPending] = useState<Pending | null>(null);
  const [done, setDone] = useState(0);
  const [toast, setToast] = useState("");
  const fileInput = useRef<HTMLInputElement>(null);

  // AI 제안 (W-21, D-51) — 사진을 찍으면 공종을 추천하고 설명을 써 준다. 사람이 고친 값은 덮어쓰지 않는다
  const [ai, setAi] = useState<Ai>({ state: "idle" });
  const [applied, setApplied] = useState<{ work: WorkPick | null; note: string }>({ work: null, note: "" });
  const [pickerKey, setPickerKey] = useState(0); // 공종 고르기는 처음 값만 읽으므로, AI 가 채우면 새로 그린다
  const aiSeq = useRef(0);
  const latest = useRef({ work, note, applied });
  useEffect(() => {
    latest.current = { work, note, applied };
  });

  // 감리 회원은 감리 분류만 올린다 (D-35)
  const categories = site ? categoriesFor(site.role) : [];
  const supervisor = site?.role === "supervisor";
  const cats = useMemo(() => (supervisor ? (["감리"] as Category[]) : chosen), [supervisor, chosen]);
  // 긴급은 받을 팀이 있는 분류에만 (D-38)
  const urgentTeams = TEAMS.filter((t) => cats.includes(t));
  const urgent = urgentOn && urgentTeams.length > 0;
  // 긴급은 조치 필요다. 감리 회원은 조치 완료로 올릴 수 없다 (D-42, D-50)
  const state: ActionState = urgent ? "needed" : supervisor && action === "done" ? "none" : action;
  const actionChoices = supervisor ? ACTION_STATES.filter((a) => a !== "done") : ACTION_STATES;

  function chooseSite(id: string) {
    saveSiteId(id);
    notify();
  }

  // 현장 공종 목록 (W-09, D-48) — 기술 › 공종 › 세부공종. 최근 쓴 것은 바로 누르는 단추로
  useEffect(() => {
    if (!site) return;
    loadWorkRows(createClient(), site.id).then((rows) => {
      setWorkRows(rows);
      setRecentWork(loadRecentWork(site.id));
    });
  }, [site]);

  const board: Board | null = useMemo(
    () =>
      site && location && shot
        ? {
            siteName: site.name,
            location: location.label,
            categories: inOrder(cats).join(" · ") || "(분류를 고르세요)",
            workType: work.name.trim() ? workLabel({ name: work.name.trim(), detail: work.detail }) : "(공종을 고르세요)",
            note,
            takenAt: shot.takenAt,
            author,
          }
        : null,
    [site, location, shot, cats, work, note, author],
  );

  // 보드판 미리보기 (W-12) — 입력이 멈추면 다시 그린다
  useEffect(() => {
    if (!shot || !board) return;
    let url = "";
    const t = setTimeout(async () => {
      setPending(null); // 보드판 내용이 바뀌면 다시 시도용 파일도 새로 만든다
      const img = await loadImage(shot.file);
      url = URL.createObjectURL(await renderWithBoard(img, 1280, board));
      setPreview(url);
    }, 250);
    return () => {
      clearTimeout(t);
      if (url) URL.revokeObjectURL(url);
    };
  }, [shot, board]);

  const onQrText = useCallback(
    async (text: string) => {
      setScanning(false);
      setScanError("");
      const code = codeFromQr(text);
      if (!code) {
        setScanError("이 서비스의 QR이 아닙니다");
        return;
      }
      const r = await resolveTag(createClient(), code);
      if (!r.ok) {
        setScanError(r.reason);
        return;
      }
      if (site && r.location.siteId !== site.id) {
        setScanError(`지금 고른 현장(${site.name})의 QR이 아닙니다. ${r.siteName} 현장의 QR입니다`);
        return;
      }
      saveLocation(r.location);
      notify();
    },
    [site],
  );

  function onShot(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setPending(null);
    setPreview("");
    setShot({ file, takenAt: new Date() }); // 촬영 시각 — 폰 시계 (W-11)
    void askAi(file);
  }

  /** 줄인 사진을 서버로 보내 공종 추천 · 설명을 받는다. 서버가 AI 를 부른다 (키는 서버에만) */
  async function askAi(file: Blob) {
    if (!site) return;
    const mine = ++aiSeq.current;
    setAi({ state: "loading" });
    try {
      const form = new FormData();
      form.set("site", site.id);
      form.set("place", location?.label ?? "");
      form.set("image", await renderPlain(await loadImage(file), 1024), "photo.jpg");
      const res = await fetch("/api/photos/suggest", { method: "POST", body: form });
      if (mine !== aiSeq.current) return; // 그 사이 다시 찍었다
      if (res.status === 503) return setAi({ state: "off" });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error);
      setAi({ state: "ok", ...body });
      fillFromAi(body);
    } catch {
      if (mine === aiSeq.current) setAi({ state: "error" });
    }
  }

  /** 비어 있거나 AI 가 채운 그대로인 칸만 채운다. 확실하지 않은 공종은 제안만 하고 채우지 않는다 */
  function fillFromAi(s: { work: WorkRow | null; confidence: string; description: string }) {
    const cur = latest.current;
    const next = { ...cur.applied };
    if (s.work && s.confidence !== "low" && (!cur.work.name || (cur.applied.work && sameWork(cur.work, cur.applied.work)))) {
      next.work = { tech: s.work.tech, name: s.work.name, detail: s.work.detail };
      setWork(next.work);
      setPickerKey((k) => k + 1);
    }
    if (s.description && (!cur.note.trim() || cur.note === cur.applied.note)) {
      next.note = s.description;
      setNote(s.description);
    }
    setApplied(next);
  }

  function useAiWork(w: WorkRow) {
    const pick = { tech: w.tech, name: w.name, detail: w.detail };
    setWork(pick);
    setPickerKey((k) => k + 1);
    setApplied((a) => ({ ...a, work: pick }));
  }

  const ready = Boolean(site && location && shot && cats.length > 0 && work.name.trim());

  async function upload() {
    if (!site || !location || !shot || !board) return;
    setConfirming(false);
    setPhase("uploading");
    setUploadError("");
    try {
      // 다시 시도할 때는 같은 사진 id · 파일을 그대로 쓴다 (이미 올라간 파일은 건너뜀)
      let p = pending;
      if (!p) {
        const img = await loadImage(shot.file);
        p = {
          id: crypto.randomUUID(),
          original: shot.file, // 원본은 촬영 그대로 (D-09)
          display: await renderWithBoard(img, 1920, board),
          thumb: await renderWithBoard(img, 400, board),
          takenAt: shot.takenAt,
        };
        setPending(p);
      }
      const supabase = createClient();
      const path = (kind: string) => `${kind}/${site.id}/${p.id}.jpg`; // 데이터 형식 3장
      for (const [kind, blob] of [
        ["original", p.original],
        ["display", p.display],
        ["thumb", p.thumb],
      ] as const) {
        const { error } = await supabase.storage
          .from("photos")
          .upload(path(kind), blob, { contentType: blob.type || "image/jpeg", upsert: false });
        if (error && !/exists|duplicate/i.test(error.message)) throw new Error(`${kind} 파일: ${error.message}`);
      }
      const { error } = await supabase.from("photos").insert({
        id: p.id,
        site_id: site.id,
        space_id: location.spaceId,
        tag_id: location.tagId,
        taken_at: p.takenAt.toISOString(),
        is_construction: cats.includes("시공"),
        is_safety: cats.includes("안전"),
        is_quality: cats.includes("품질"),
        is_facility: cats.includes("설비"),
        is_supervision: cats.includes("감리"),
        is_urgent: urgent,
        action_state: state,
        ...workColumns(work),
        note: note.trim() || null,
        original_path: path("original"),
        display_path: path("display"),
        thumb_path: path("thumb"),
      });
      if (error && error.code !== "23505") throw new Error(error.message); // 23505: 다시 시도 중 이미 저장됨

      // 연속 촬영 (W-15) — 위치 · 분류 · 공종은 그대로, 사진 · 메모만 비운다
      rememberWork(site.id, { ...work, name: work.name.trim() });
      setRecentWork(loadRecentWork(site.id));
      setDone((n) => n + 1);
      setToast(`올렸습니다 — ${location.label}`);
      setTimeout(() => setToast(""), 3000);
      setShot(null);
      setPreview("");
      setNote("");
      aiSeq.current++;
      setAi({ state: "idle" });
      setApplied({ work: null, note: "" });
      setPending(null);
      setUrgentOn(false); // 긴급은 사진마다 정한다. 연속 촬영에 이어지지 않는다
      setPhase("idle");
      if (urgent) setAlert(await sendUrgent(p.id));
    } catch (e) {
      setUploadError((e as Error).message);
      setPhase("error");
    }
  }

  // 사진은 이미 올라갔다. 알림이 실패해도 사진을 다시 올리지 않고, 전화로 알리도록 안내한다
  async function sendUrgent(photoId: string) {
    try {
      const res = await fetch(`/api/photos/${photoId}/urgent`, { method: "POST" });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error);
      if (body.delivered === 0)
        return { ok: false, text: `${body.people}명 중 알림을 받은 사람이 없습니다. 지금 전화로 알리세요` };
      return { ok: true, text: `긴급 알림을 ${body.people}명 중 ${body.delivered}명에게 보냈습니다. 위험하면 전화로도 알리세요` };
    } catch (e) {
      return { ok: false, text: `긴급 알림을 보내지 못했습니다 (${(e as Error).message}). 지금 전화로 알리세요` };
    }
  }

  const minutes = location && now ? Math.max(0, Math.floor((now - location.scannedAt) / 60_000)) : 0;

  return (
    <div className="mx-auto flex w-full max-w-md flex-col gap-4 px-4 py-4 pb-28">
      {/* 현장 (W-02) */}
      {sites.length > 1 ? (
        <select
          value={site?.id ?? ""}
          onChange={(e) => chooseSite(e.target.value)}
          className="rounded-lg border border-slate-300 px-3 py-2.5 font-semibold"
        >
          <option value="" disabled>
            현장을 고르세요
          </option>
          {sites.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
      ) : (
        <p className="font-semibold">{sites[0].name}</p>
      )}

      {/* 위치 (W-04, W-06) */}
      {site && (
        <section className={`rounded-2xl p-4 ${location ? "bg-brand text-white" : "border-2 border-dashed border-slate-300"}`}>
          {location ? (
            <>
              <p className="text-xs opacity-80">현재 위치 · {minutes === 0 ? "방금" : `${minutes}분 전`} 스캔</p>
              <p className="mt-1 text-2xl font-bold leading-snug">📍 {location.label}</p>
              <button type="button" onClick={() => setScanning(true)} className="mt-3 rounded-lg bg-white/20 px-3 py-1.5 text-sm">
                QR 다시 찍기
              </button>
            </>
          ) : (
            <>
              <p className="mb-3 text-slate-600">
                {expired ? "30분이 지나 위치가 풀렸습니다. 공간 입구의 QR을 다시 찍으세요" : "공간 입구의 QR을 찍어 위치를 정하세요"}
              </p>
              <button type="button" onClick={() => setScanning(true)} className="w-full rounded-xl bg-brand py-4 text-lg font-bold text-white">
                QR 찍기
              </button>
            </>
          )}
          {scanError && <p className="mt-3 rounded-lg bg-red-50 p-2 text-sm text-red-700">{scanError}</p>}
        </section>
      )}

      {/* 촬영 (W-07) */}
      {location && (
        <section className="flex flex-col gap-3">
          <input ref={fileInput} type="file" accept="image/*" capture="environment" onChange={onShot} className="hidden" />
          {shot ? (
            <div className="flex flex-col gap-2">
              {preview ? (
                // eslint-disable-next-line @next/next/no-img-element -- 폰에서 방금 만든 미리보기(blob:)라 최적화 대상이 아니다
                <img src={preview} alt="보드판 미리보기" className="w-full rounded-xl border border-slate-200" />
              ) : (
                <div className="flex aspect-[4/3] items-center justify-center rounded-xl bg-slate-100 text-sm text-slate-500">
                  보드판을 그리는 중…
                </div>
              )}
              <button type="button" onClick={() => fileInput.current?.click()} className="text-sm text-slate-600 underline">
                다시 찍기
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => fileInput.current?.click()}
              className="rounded-2xl bg-slate-900 py-6 text-lg font-bold text-white"
            >
              📷 사진 찍기
            </button>
          )}

          {/* 분류 (W-08) — 여러 개, 최소 1개, 항상 시공 → 안전 → 품질 → 설비 → 감리. 감리 회원은 감리로 고정 */}
          <div>
            <p className="mb-1.5 text-sm font-semibold">분류</p>
            {supervisor ? (
              <p className="rounded-xl bg-brand-soft px-3 py-3 font-semibold text-brand">감리 사진으로 올립니다</p>
            ) : (
              <div className="grid grid-cols-5 gap-1.5">
                {categories.map((c) => {
                  const on = cats.includes(c);
                  return (
                    <button
                      key={c}
                      type="button"
                      aria-pressed={on}
                      onClick={() => setChosen(on ? chosen.filter((x) => x !== c) : [...chosen, c])}
                      className={`rounded-xl border-2 py-3 text-base font-bold ${on ? "border-brand bg-brand text-white" : "border-slate-300"}`}
                    >
                      {c}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* 조치 상태 (W-20, D-50) — 일반 사진 · 조치가 필요한 사진 · 조치를 끝낸 사진. 안 고르면 일반 */}
          <div>
            <p className="mb-1.5 text-sm font-semibold">조치 상태</p>
            <div className={`grid gap-1.5 ${actionChoices.length === 3 ? "grid-cols-3" : "grid-cols-2"}`}>
              {actionChoices.map((a) => {
                const on = state === a;
                return (
                  <button
                    key={a}
                    type="button"
                    aria-pressed={on}
                    disabled={urgent && a !== "needed"}
                    onClick={() => setAction(a)}
                    className={`rounded-xl border-2 py-3 text-base font-bold disabled:opacity-40 ${on ? ACTION_BUTTON_ON[a] : "border-slate-300"}`}
                  >
                    {ACTION_LABEL[a]}
                  </button>
                );
              })}
            </div>
            <p className="mt-1 text-xs text-slate-500">
              {urgent
                ? "긴급 사진은 조치 필요로 올라갑니다"
                : state === "none"
                  ? "보고서용이나 기록용 사진입니다"
                  : state === "needed"
                    ? "고쳐야 할 곳을 찍습니다 (조치 전)"
                    : "고친 뒤의 모습을 찍습니다 (조치 후)"}
            </p>
          </div>

          {/* 긴급 (W-18) — 고른 분류의 팀과 관리자에게 바로 알림. 사진마다 정한다 */}
          {!supervisor && (
            <label
              className={`flex min-h-11 items-center gap-3 rounded-xl border-2 px-3 py-2.5 ${
                urgent ? "border-red-600 bg-red-50" : "border-slate-300"
              } ${urgentTeams.length === 0 ? "opacity-50" : ""}`}
            >
              <input
                type="checkbox"
                checked={urgent}
                disabled={urgentTeams.length === 0}
                onChange={(e) => setUrgentOn(e.target.checked)}
                className="h-5 w-5 accent-red-600"
              />
              <span className="text-sm">
                <span className="font-bold text-red-700">긴급</span>
                {urgentTeams.length > 0
                  ? ` — ${urgentTeams.join(" · ")}팀과 관리자에게 바로 알립니다`
                  : " — 시공 · 안전 · 품질 · 설비 중 하나를 고르면 쓸 수 있습니다"}
              </span>
            </label>
          )}

          {/* 공종 (W-09, D-48) — 기술 › 공종 › 세부공종을 고르거나 공종을 직접. 공종은 비울 수 없다 */}
          <div>
            <p className="mb-1.5 text-sm font-semibold">공종</p>
            <WorkTypePicker
              key={pickerKey}
              rows={workRows}
              value={work}
              onChange={setWork}
              recent={recentWork}
              fieldClass="w-full rounded-xl border border-slate-300 px-3 py-3 text-base"
            />
            {shot && <AiWorkHint ai={ai} work={work} onUse={useAiWork} onRetry={() => void askAi(shot.file)} />}
          </div>

          {/* 메모 (W-10) — 비워도 됨 */}
          <div>
            <p className="mb-1.5 text-sm font-semibold">메모 (지적 내용)</p>
            <textarea
              value={note}
              onChange={(e) => setNote(e.target.value)}
              maxLength={200}
              rows={2}
              placeholder="예: 안전난간 높이 미달"
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-base"
            />
            {note && note === applied.note && (
              <p className="mt-1 text-xs text-brand">✨ AI가 사진을 보고 쓴 설명입니다. 사실과 다르면 고치세요</p>
            )}
            {ai.state === "ok" && ai.description && note !== ai.description && (
              <button type="button" onClick={() => setNote(ai.description)} className="mt-1 text-xs text-brand underline">
                ✨ AI 설명으로 바꾸기
              </button>
            )}
          </div>

          <p className="text-xs text-slate-500">
            위치 · 작성자({author}) · 공사명 · 시각은 자동으로 들어갑니다. 이번에 올린 사진 {done}장
          </p>
          {phase === "error" && (
            <p className="rounded-lg bg-red-50 p-3 text-sm text-red-700">
              올리지 못했습니다: {uploadError}. 통신이 되는 곳에서 [다시 시도]를 누르세요. 사진은 그대로 있습니다
            </p>
          )}
        </section>
      )}

      {/* 올리기 (W-13, W-14) — 화면 아래에 고정, 한 손으로 */}
      {location && (
        <div className="fixed inset-x-0 bottom-0 z-20 border-t border-slate-200 bg-white p-3">
          <button
            type="button"
            disabled={!ready || phase === "uploading"}
            onClick={() => setConfirming(true)}
            className="mx-auto block w-full max-w-md rounded-2xl bg-brand py-4 text-lg font-bold text-white disabled:opacity-40"
          >
            {phase === "uploading" ? "올리는 중…" : phase === "error" ? "다시 시도" : "올리기"}
          </button>
          {!ready && phase !== "uploading" && (
            <p className="mt-1 text-center text-xs text-slate-500">
              {!shot ? "사진을 찍으세요" : cats.length === 0 ? "분류를 하나 이상 고르세요" : "공종을 고르세요"}
            </p>
          )}
        </div>
      )}

      {confirming && location && (
        <div className="fixed inset-0 z-40 flex items-end justify-center bg-black/50 p-4 sm:items-center">
          <div className="w-full max-w-md rounded-2xl bg-white p-5">
            <p className="text-sm text-slate-500">이 위치에 올립니다</p>
            <p className="mt-1 text-xl font-bold">📍 {location.label}</p>
            <p className="mt-2 text-sm text-slate-600">
              {inOrder(cats).join(" · ")} · {workLabel(work)} · {ACTION_LABEL[state]}
              {note && ` · ${note}`}
            </p>
            {cats.includes("감리") && !supervisor && (
              <p className="mt-2 rounded-lg bg-amber-50 p-2 text-sm text-amber-900">감리에게도 보이는 사진입니다</p>
            )}
            {urgent && (
              <p className="mt-2 rounded-lg bg-red-50 p-2 text-sm font-semibold text-red-700">
                긴급 — {urgentTeams.join(" · ")}팀과 관리자에게 바로 알림이 갑니다. 알림은 되돌릴 수 없습니다
              </p>
            )}
            <div className="mt-4 grid grid-cols-2 gap-2">
              <button type="button" onClick={() => setConfirming(false)} className="rounded-xl border border-slate-300 py-3 font-semibold">
                취소
              </button>
              <button
                type="button"
                onClick={upload}
                className={`rounded-xl py-3 font-semibold text-white ${urgent ? "bg-red-600" : "bg-brand"}`}
              >
                {urgent ? "긴급으로 올리기" : "올리기"}
              </button>
            </div>
          </div>
        </div>
      )}

      {toast && (
        <p className="fixed inset-x-4 top-20 z-30 mx-auto max-w-md rounded-xl bg-emerald-600 p-3 text-center font-semibold text-white shadow-lg">
          ✓ {toast}
        </p>
      )}

      {alert && (
        <div
          role="alert"
          className={`fixed inset-x-4 top-20 z-30 mx-auto flex max-w-md items-start gap-2 rounded-xl p-3 font-semibold text-white shadow-lg ${
            alert.ok ? "bg-slate-900" : "bg-red-600"
          }`}
        >
          <p className="flex-1">{alert.text}</p>
          <button type="button" onClick={() => setAlert(null)} className="min-h-11 rounded-lg bg-white/20 px-3">
            닫기
          </button>
        </div>
      )}

      {scanning && <QrScanner onText={onQrText} onClose={() => setScanning(false)} />}
    </div>
  );
}
