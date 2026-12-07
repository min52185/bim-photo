"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { loadImage, renderWithBoard } from "@/lib/board";
import { inOrder, type Category } from "@/lib/categories";
import { locationLabel } from "@/lib/field-location";
import { ACTION_BUTTON_ON, ACTION_LABEL, ACTION_STATES, type ActionState } from "@/lib/photo-tone";
import type { Photo } from "@/lib/photos";
import { categoriesFor, type Role } from "@/lib/roles";
import { createClient } from "@/lib/supabase/client";
import { loadWorkRows, workColumns, workFullLabel, workLabel, type WorkPick, type WorkRow } from "@/lib/work-types";
import { WorkTypePicker } from "@/components/work-type-picker";

export type Me = { id: string; name: string; role: Role };

const dateText = new Intl.DateTimeFormat("ko-KR", {
  timeZone: "Asia/Seoul",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

const button = "min-h-11 rounded border border-white/40 px-3 disabled:opacity-50";

/**
 * 크게 보기의 동작 — 고치기 (P-10) · 취소 (P-11) · 조치 완료 (P-15) · 이력 · 긴급 확인 (P-14).
 * 권한은 서버 함수가 다시 검사한다 (데이터 형식 17장, 결정 D-36)
 */
export function PhotoActions({ photo, me, siteName }: { photo: Photo; me: Me; siteName: string }) {
  const router = useRouter();
  const [panel, setPanel] = useState<"" | "edit" | "cancel" | "history">("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const canChange = me.role === "admin" || photo.uploaderId === me.id;
  const toggle = (next: typeof panel) => {
    setError("");
    setPanel(panel === next ? "" : next);
  };

  async function run(call: () => PromiseLike<{ error: { message: string } | null }>) {
    setBusy(true);
    setError("");
    const { error } = await call();
    setBusy(false);
    if (error) setError(error.message);
    else router.refresh();
  }

  const acked = photo.ackedBy.includes(me.name);
  return (
    <>
      {canChange && (
        <button type="button" onClick={() => toggle("edit")} className={button}>
          고치기
        </button>
      )}
      {me.role !== "supervisor" && photo.actionState !== "none" && (
        <button
          type="button"
          disabled={busy}
          onClick={() =>
            run(() =>
              createClient().rpc("set_photo_status", {
                p_photo_id: photo.id,
                p_status: photo.actionState === "needed" ? "resolved" : "open",
              }),
            )
          }
          className={button}
        >
          {photo.actionState === "needed" ? "조치 완료" : "조치 필요로"}
        </button>
      )}
      {canChange && (
        <button type="button" onClick={() => toggle("cancel")} className={button}>
          사진 취소
        </button>
      )}
      {photo.editedAt && (
        <button type="button" onClick={() => toggle("history")} className={button}>
          이력
        </button>
      )}
      {photo.isUrgent && !acked && (
        <button
          type="button"
          disabled={busy}
          onClick={() => run(() => createClient().rpc("ack_photo", { p_photo_id: photo.id }))}
          className="min-h-11 rounded bg-red-600 px-3 font-semibold text-white disabled:opacity-50"
        >
          확인했습니다
        </button>
      )}
      {photo.isUrgent && (
        <span className="self-center text-white/80">
          {photo.ackedBy.length > 0 ? `확인: ${photo.ackedBy.join(", ")}` : "아직 확인한 사람이 없습니다"}
        </span>
      )}
      {error && <p className="w-full rounded bg-red-600 px-2 py-1 text-white">{error}</p>}

      {panel === "edit" && (
        <EditPanel photo={photo} me={me} siteName={siteName} onDone={() => { setPanel(""); router.refresh(); }} />
      )}
      {panel === "cancel" && <CancelPanel photo={photo} onDone={() => router.refresh()} />}
      {panel === "history" && <HistoryPanel photoId={photo.id} />}
    </>
  );
}

const Card = ({ children }: { children: React.ReactNode }) => (
  <div className="flex max-h-[55dvh] w-full max-w-lg flex-col gap-3 overflow-y-auto rounded-lg bg-white p-3 text-slate-900">
    {children}
  </div>
);

/** 분류 · 공종 · 메모 고치기. 원본으로 보드판을 다시 그려 새 파일로 올린다. 위치 · 시각 · 작성자는 그대로 (D-36) */
function EditPanel({ photo, me, siteName, onDone }: { photo: Photo; me: Me; siteName: string; onDone: () => void }) {
  const [cats, setCats] = useState(photo.categoryKey.split(",") as Category[]);
  const [work, setWork] = useState<WorkPick>({
    tech: photo.workTech ?? "",
    name: photo.workType,
    detail: photo.workDetail ?? "",
  });
  const [note, setNote] = useState(photo.note ?? "");
  const [action, setAction] = useState<ActionState>(photo.actionState);
  const [workRows, setWorkRows] = useState<WorkRow[] | null>(null);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    loadWorkRows(createClient(), photo.siteId).then(setWorkRows);
  }, [photo.siteId]);

  const fixed = me.role === "supervisor";
  const ready = cats.length > 0 && work.name.trim() !== "";

  async function save() {
    setError("");
    setStatus("보드판을 다시 그리는 중…");
    try {
      const res = await fetch(photo.originalUrl);
      if (!res.ok) throw new Error(`원본을 읽지 못했습니다 (HTTP ${res.status})`);
      const image = await loadImage(await res.blob());
      const board = {
        siteName,
        location: locationLabel(photo.buildingName, { level: photo.level, unit: photo.unit, name: photo.spaceName }),
        categories: inOrder(cats).join(" · "),
        workType: workLabel({ name: work.name.trim(), detail: work.detail }),
        note: note.trim(),
        takenAt: new Date(photo.takenAt),
        author: photo.uploaderName,
      };
      // 이전 파일은 그대로 두고 새 이름으로 올린다 (데이터 형식 3장)
      const revision = crypto.randomUUID().replaceAll("-", "").slice(0, 8);
      const path = (kind: string) => `${kind}/${photo.siteId}/${photo.id}-${revision}.jpg`;
      const supabase = createClient();
      for (const [kind, side] of [["display", 1920], ["thumb", 400]] as const) {
        setStatus("새 보드판을 올리는 중…");
        const blob = await renderWithBoard(image, side, board);
        const { error } = await supabase.storage
          .from("photos")
          .upload(path(kind), blob, { contentType: "image/jpeg", upsert: false });
        if (error) throw new Error(error.message);
      }
      const { error } = await supabase.rpc("edit_photo", {
        p_photo_id: photo.id,
        p_is_construction: cats.includes("시공"),
        p_is_safety: cats.includes("안전"),
        p_is_quality: cats.includes("품질"),
        p_is_supervision: cats.includes("감리"),
        p_is_facility: cats.includes("설비"),
        p_work_tech: workColumns(work).work_tech,
        p_work_type: workColumns(work).work_type,
        p_work_detail: workColumns(work).work_detail,
        p_note: note.trim(),
        p_display_path: path("display"),
        p_thumb_path: path("thumb"),
      });
      if (error) throw new Error(error.message);
      // 조치 상태는 보드판과 상관없는 값이라 따로 바꾼다 (감리 회원은 바꿀 수 없다)
      if (!fixed && action !== photo.actionState) {
        const changed = await supabase.rpc("set_photo_action_state", { p_photo_id: photo.id, p_state: action });
        if (changed.error) throw new Error(`분류 · 공종 · 메모는 저장했지만 조치 상태는 바꾸지 못했습니다: ${changed.error.message}`);
      }
      onDone();
    } catch (e) {
      setStatus("");
      setError((e as Error).message);
    }
  }

  const field = "w-full rounded border border-slate-300 px-2 py-2 text-base";
  return (
    <Card>
      <p className="text-xs text-slate-600">사진 · 위치 · 시각 · 작성자는 바꿀 수 없습니다. 고친 내용은 이력에 남습니다</p>
      {!fixed && (
        <div className="flex flex-wrap gap-1.5">
          {categoriesFor(me.role).map((c) => {
            const on = cats.includes(c);
            return (
              <button
                key={c}
                type="button"
                aria-pressed={on}
                onClick={() => setCats(on ? cats.filter((x) => x !== c) : [...cats, c])}
                className={`min-h-11 rounded border-2 px-3 font-semibold ${on ? "border-brand bg-brand text-white" : "border-slate-300"}`}
              >
                {c}
              </button>
            );
          })}
        </div>
      )}
      {!fixed && (
        <div className="flex flex-col gap-1 text-sm font-semibold">
          조치 상태
          <div className="grid grid-cols-3 gap-1.5">
            {ACTION_STATES.map((a) => {
              const on = action === a;
              const blocked = a === "none" && photo.isUrgent; // 긴급 사진은 일반일 수 없다
              return (
                <button
                  key={a}
                  type="button"
                  aria-pressed={on}
                  disabled={blocked}
                  onClick={() => setAction(a)}
                  className={`min-h-11 rounded border-2 px-1 text-sm font-semibold disabled:opacity-40 ${on ? ACTION_BUTTON_ON[a] : "border-slate-300 font-normal"}`}
                >
                  {ACTION_LABEL[a]}
                </button>
              );
            })}
          </div>
        </div>
      )}
      <div className="flex flex-col gap-1 text-sm font-semibold">
        공종
        <WorkTypePicker rows={workRows} value={work} onChange={setWork} fieldClass={`${field} font-normal`} />
      </div>
      <label className="flex flex-col gap-1 text-sm font-semibold">
        메모
        <textarea value={note} maxLength={200} rows={2} onChange={(e) => setNote(e.target.value)} className={field} />
      </label>
      {error && <p className="text-sm text-red-600">{error}</p>}
      <button
        type="button"
        disabled={!ready || status !== ""}
        onClick={save}
        className="min-h-11 rounded bg-brand px-3 font-semibold text-white disabled:opacity-50"
      >
        {status || "저장"}
      </button>
    </Card>
  );
}

/** 취소 — 목록에서 빠지고 기록과 파일은 남는다. 장소가 틀린 사진은 취소하고 맞는 QR로 다시 올린다 (P-11) */
function CancelPanel({ photo, onDone }: { photo: Photo; onDone: () => void }) {
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function cancel() {
    setBusy(true);
    setError("");
    const { error } = await createClient().rpc("cancel_photo", { p_photo_id: photo.id, p_reason: reason.trim() });
    setBusy(false);
    if (error) setError(error.message);
    else onDone();
  }

  return (
    <Card>
      <p className="text-sm">
        취소하면 사진 목록과 3D 보기에서 빠집니다. 파일과 기록은 지워지지 않고, 되돌릴 수 없습니다. 위치가 틀렸다면 맞는 QR로 다시
        올리세요.
      </p>
      <label className="flex flex-col gap-1 text-sm font-semibold">
        취소 사유
        <input
          value={reason}
          maxLength={100}
          onChange={(e) => setReason(e.target.value)}
          placeholder="예: 다른 방에 올림"
          className="w-full rounded border border-slate-300 px-2 py-2 text-base"
        />
      </label>
      {error && <p className="text-sm text-red-600">{error}</p>}
      <button
        type="button"
        disabled={busy || reason.trim() === ""}
        onClick={cancel}
        className="min-h-11 rounded bg-red-600 px-3 font-semibold text-white disabled:opacity-50"
      >
        이 사진 취소
      </button>
    </Card>
  );
}

type EditValues = {
  category?: string;
  work_tech?: string | null;
  work_type?: string;
  work_detail?: string | null;
  note?: string | null;
  action_state?: ActionState;
};

type Edit = {
  id: string;
  action: "edit" | "cancel" | "resolve" | "reopen";
  editor_name: string;
  before: EditValues | null;
  after: EditValues | null;
  created_at: string;
};

// 예전 이력에는 기술 · 세부공종이 없다
const workOf = (v: EditValues | null) => workFullLabel({ tech: v?.work_tech, name: v?.work_type ?? "", detail: v?.work_detail });

/** 고친 내용을 사람이 읽는 말로 */
function describe(e: Edit) {
  if (e.action === "resolve") return "조치 완료";
  if (e.action === "reopen") return "조치 필요로";
  const changes = [
    e.before?.action_state !== e.after?.action_state &&
      `조치 상태 ${ACTION_LABEL[e.before?.action_state ?? "none"]} → ${ACTION_LABEL[e.after?.action_state ?? "none"]}`,
    e.before?.category !== e.after?.category && `분류 ${e.before?.category} → ${e.after?.category}`,
    workOf(e.before) !== workOf(e.after) && `공종 ${workOf(e.before)} → ${workOf(e.after)}`,
    e.before?.note !== e.after?.note && `메모 "${e.before?.note ?? ""}" → "${e.after?.note ?? ""}"`,
  ].filter(Boolean);
  return changes.join(", ") || "내용 변경 없음";
}

/** 고친 이력 (P-10). 그 사진을 볼 수 있는 사람은 모두 본다 */
function HistoryPanel({ photoId }: { photoId: string }) {
  const [edits, setEdits] = useState<Edit[] | null>(null);

  useEffect(() => {
    createClient()
      .from("photo_edits")
      .select("id, action, editor_name, before, after, created_at")
      .eq("photo_id", photoId)
      .order("created_at", { ascending: false })
      .then(({ data }) => setEdits((data ?? []) as Edit[]));
  }, [photoId]);

  return (
    <Card>
      {edits === null ? (
        <p className="text-sm text-slate-500">불러오는 중…</p>
      ) : (
        <ul className="flex flex-col gap-2 text-sm">
          {edits.map((e) => (
            <li key={e.id}>
              <span className="text-xs text-slate-500">
                {dateText.format(new Date(e.created_at))} · {e.editor_name}
              </span>
              <p>{describe(e)}</p>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
