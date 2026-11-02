import type { Metadata } from "next";
import { headers } from "next/headers";
import { Suspense } from "react";
import { AdminShell } from "@/components/admin-shell";
import { ROLE_LABEL, type Role } from "@/lib/roles";
import { siteOrigin } from "@/lib/site-origin";
import { createClient } from "@/lib/supabase/server";
import { CancelInviteButton, CopyButton, InviteForm, TeamPicker } from "./members-client";

export const metadata: Metadata = { title: "구성원" };

// 관리자 웹 — 구성원 목록 · 초대 (A-03, 결정 D-27). 초대는 메일 대신 링크를 복사해 카톡 등으로 보낸다
export default function MembersPage({ params }: PageProps<"/admin/[site]">) {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-slate-500">불러오는 중…</p>}>
      {params.then(({ site }) => (
        <AdminShell siteCode={site} tab="members">
          {({ site: s }) => <Members siteId={s.id} />}
        </AdminShell>
      ))}
    </Suspense>
  );
}

// 받지 않은 초대 (그 현장 관리자만 읽힘 — 003 invitations_read_admin). 만료 여부는 요청 때 계산
async function openInvites(siteId: string) {
  const supabase = await createClient();
  const { data } = await supabase
    .from("invitations")
    .select("id, email, role, token, expires_at")
    .eq("site_id", siteId)
    .is("accepted_at", null)
    .order("created_at", { ascending: false });
  const now = Date.now();
  return (data ?? []).map((inv) => ({ ...inv, expired: new Date(inv.expires_at).getTime() < now }));
}

async function Members({ siteId }: { siteId: string }) {
  const supabase = await createClient();
  const origin = siteOrigin(await headers());

  const { data: members } = await supabase.from("site_members").select("user_id, role, teams").eq("site_id", siteId);
  const ids = (members ?? []).map((m) => m.user_id);
  // 관리자는 자기 현장 구성원의 이름을 읽을 수 있다 (003 profiles_read_site_admin)
  const { data: profiles } = ids.length
    ? await supabase.from("profiles").select("user_id, display_name").in("user_id", ids)
    : { data: [] };
  const nameOf = new Map((profiles ?? []).map((p) => [p.user_id, p.display_name]));
  // 긴급 알림을 켠 사람 (구독 주소는 관리자에게도 보이지 않는다)
  const { data: pushIds } = await supabase.rpc("members_with_push", { p_site_id: siteId });
  const withPush = new Set((pushIds ?? []) as string[]);

  const invites = await openInvites(siteId);

  return (
    <div className="grid gap-8 md:grid-cols-2">
      <section className="flex flex-col gap-3">
        <h2 className="font-semibold">구성원 {members?.length ?? 0}명</h2>
        <ul className="divide-y divide-slate-200 rounded-xl border border-slate-200">
          {(members ?? [])
            .map((m) => ({ ...m, name: nameOf.get(m.user_id) ?? "(이름 없음)" }))
            .sort((a, b) => (a.role === b.role ? a.name.localeCompare(b.name, "ko") : a.role === "admin" ? -1 : 1))
            .map((m) => (
              <li key={m.user_id} className="flex flex-col gap-2 px-4 py-2.5 text-sm">
                <div className="flex items-center justify-between gap-2">
                  <span>{m.name}</span>
                  <span className="text-slate-500">
                    {ROLE_LABEL[m.role as Role]}
                    {m.role !== "supervisor" && (withPush.has(m.user_id) ? " · 알림 켜짐" : " · 알림 꺼짐")}
                  </span>
                </div>
                {m.role !== "supervisor" && <TeamPicker siteId={siteId} userId={m.user_id} teams={m.teams} />}
              </li>
            ))}
        </ul>
        <p className="text-xs text-slate-500">
          긴급 사진은 그 분류의 팀과 관리자에게 알림이 갑니다. 알림은 각자 내 현장 화면에서 켭니다. 역할 바꾸기 · 구성원 빼기는
          확장안입니다 (A-03)
        </p>
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="font-semibold">초대하기</h2>
        <InviteForm siteId={siteId} origin={origin} />

        <h3 className="mt-4 text-sm font-semibold">받지 않은 초대 {invites?.length ?? 0}개</h3>
        {(invites ?? []).length === 0 ? (
          <p className="text-sm text-slate-500">없습니다</p>
        ) : (
          <ul className="divide-y divide-slate-200 rounded-xl border border-slate-200">
            {(invites ?? []).map((inv) => (
              <li key={inv.id} className="flex flex-col gap-1.5 px-4 py-3 text-sm">
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate">{inv.email}</span>
                  <span className="shrink-0 text-slate-500">
                    {ROLE_LABEL[inv.role as Role]}
                    {inv.expired && " · 만료됨"}
                  </span>
                </div>
                <div className="flex gap-2">
                  <CopyButton text={`${origin}/invite/${inv.token}`} label="링크 복사" />
                  <CancelInviteButton id={inv.id} />
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
