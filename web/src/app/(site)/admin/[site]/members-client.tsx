"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { inputClass } from "@/components/auth-card";
import { TEAMS } from "@/lib/categories";
import { createClient } from "@/lib/supabase/client";

/** 초대 링크 만들기 — 서버 함수 invite_member. 같은 이메일을 다시 초대하면 같은 링크 (데이터 형식 14장) */
export function InviteForm({ siteId, origin }: { siteId: string; origin: string }) {
  const router = useRouter();
  const [link, setLink] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setPending(true);
    setError("");
    setLink("");

    const { data, error } = await createClient().rpc("invite_member", {
      p_site_id: siteId,
      p_email: String(form.get("email")).trim(),
      p_role: String(form.get("role")),
    });
    setPending(false);
    if (error) {
      setError(error.message);
      return;
    }
    const row = Array.isArray(data) ? data[0] : data;
    setLink(`${origin}/invite/${row.token}`);
    setNote(row.renewed ? "이미 보낸 초대가 있어 같은 링크입니다. 역할과 만료일(7일)만 새로 정했습니다" : "7일 동안 쓸 수 있습니다");
    router.refresh();
  }

  return (
    <div className="flex flex-col gap-3">
      <form onSubmit={onSubmit} className="flex flex-col gap-2 sm:flex-row sm:items-end">
        <label className="flex flex-1 flex-col gap-1.5">
          <span className="text-sm font-semibold">조원 이메일</span>
          <input name="email" type="email" required className={inputClass} />
        </label>
        <select name="role" defaultValue="member" aria-label="역할" className="rounded-lg border border-slate-300 px-2 py-3">
          <option value="member">작성자</option>
          <option value="supervisor">감리</option>
          <option value="admin">관리자</option>
        </select>
        <button
          type="submit"
          disabled={pending}
          className="shrink-0 rounded-lg bg-brand px-4 py-3 font-semibold text-white hover:opacity-90 disabled:opacity-50"
        >
          {pending ? "만드는 중…" : "초대 링크"}
        </button>
      </form>
      {error && <p className="text-sm text-red-600">{error}</p>}
      {link && (
        <div className="flex flex-col gap-2 rounded-xl bg-brand-soft p-3 text-sm">
          <p className="break-all font-mono text-xs">{link}</p>
          <div className="flex items-center gap-2">
            <CopyButton text={link} label="복사" />
            <span className="text-xs text-slate-600">{note}. 카톡 등으로 보내세요 — 메일은 보내지 않습니다</span>
          </div>
        </div>
      )}
    </div>
  );
}

export function CopyButton({ text, label }: { text: string; label: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      onClick={async () => {
        await navigator.clipboard.writeText(text);
        setDone(true);
        setTimeout(() => setDone(false), 1500);
      }}
      className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs hover:bg-slate-50"
    >
      {done ? "복사됨" : label}
    </button>
  );
}

/** 긴급 알림을 받는 팀 정하기 (A-06, 결정 D-38). 누르면 바로 저장된다 */
export function TeamPicker({ siteId, userId, teams }: { siteId: string; userId: string; teams: string[] }) {
  const router = useRouter();
  const [value, setValue] = useState(teams);
  const [error, setError] = useState("");

  async function toggle(team: string) {
    const next = value.includes(team) ? value.filter((t) => t !== team) : [...value, team];
    const before = value;
    setValue(next);
    setError("");
    const { error } = await createClient().rpc("set_member_teams", { p_site_id: siteId, p_user_id: userId, p_teams: next });
    if (error) {
      setValue(before);
      setError(error.message);
    } else router.refresh();
  }

  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {TEAMS.map((team) => {
        const on = value.includes(team);
        return (
          <button
            key={team}
            type="button"
            aria-pressed={on}
            onClick={() => toggle(team)}
            className={`min-h-11 rounded-lg border px-2.5 text-xs ${on ? "border-brand bg-brand text-white" : "border-slate-300 hover:bg-slate-50"}`}
          >
            {team}팀
          </button>
        );
      })}
      {error && <span className="text-xs text-red-600">{error}</span>}
    </div>
  );
}

/** 받지 않은 초대 취소 (관리자만, 받은 초대는 지울 수 없음 — 003 invitations_delete_admin) */
export function CancelInviteButton({ id }: { id: string }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  return (
    <button
      type="button"
      disabled={pending}
      onClick={async () => {
        if (!confirm("이 초대를 취소할까요? 링크가 더는 열리지 않습니다")) return;
        setPending(true);
        await createClient().from("invitations").delete().eq("id", id);
        router.refresh();
      }}
      className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs text-red-600 hover:bg-red-50"
    >
      취소
    </button>
  );
}
