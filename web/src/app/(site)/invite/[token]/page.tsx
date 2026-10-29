import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { getCurrentUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { AcceptInviteButton } from "./accept-button";

export const metadata: Metadata = { title: "현장 초대" };

// 초대 링크 /invite/{token} (A-03, 결정 D-27). 로그인 전에도 초대 내용을 보여주고,
// 초대받은 이메일로 가입 · 로그인한 사람만 받을 수 있다 (링크 + 이메일 둘 다 맞아야 함)
export default function InvitePage({ params }: PageProps<"/invite/[token]">) {
  return (
    <div className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center gap-6 px-4 py-12">
      <Suspense fallback={<p className="text-sm text-slate-500">초대를 확인하는 중…</p>}>
        {params.then(({ token }) => (
          <Invite token={token} />
        ))}
      </Suspense>
    </div>
  );
}

const ROLE = { admin: "관리자", member: "작성자" } as const;

type Invitation = {
  site_code: string;
  site_name: string;
  email: string;
  role: keyof typeof ROLE;
  accepted: boolean;
  expired: boolean;
};

async function Invite({ token }: { token: string }) {
  const supabase = await createClient();
  const { data } = await supabase.rpc("get_invitation", { p_token: token });
  const inv = (Array.isArray(data) ? data[0] : data) as Invitation | undefined;
  const user = await getCurrentUser();

  if (!inv) return <Notice>없는 초대 링크입니다. 링크를 다시 확인하세요.</Notice>;

  const here = `/invite/${encodeURIComponent(token)}`;
  const withEmail = (path: string) => `${path}?${new URLSearchParams({ email: inv.email, next: here })}`;

  return (
    <>
      <div className="flex flex-col gap-2">
        <p className="text-sm font-semibold text-brand">현장 초대</p>
        <h1 className="text-2xl font-bold">{inv.site_name}</h1>
        <p className="text-slate-600">
          <b>{inv.email}</b> 님을 <b>{ROLE[inv.role]}</b>(으)로 초대했습니다.
        </p>
      </div>

      {inv.accepted ? (
        <Notice>
          이미 받은 초대입니다.{" "}
          <Link href="/sites" className="underline">
            내 현장으로
          </Link>
        </Notice>
      ) : inv.expired ? (
        <Notice>만료된 초대입니다. 관리자에게 다시 초대해 달라고 하세요.</Notice>
      ) : !user ? (
        <div className="flex flex-col gap-2">
          <Link href={withEmail("/signup")} className="rounded-lg bg-brand px-4 py-3 text-center font-semibold text-white">
            {inv.email}로 가입하고 받기
          </Link>
          <Link href={withEmail("/login")} className="rounded-lg border border-slate-300 px-4 py-3 text-center font-semibold">
            이미 계정이 있으면 로그인
          </Link>
        </div>
      ) : user.email.toLowerCase() !== inv.email ? (
        <Notice>
          지금 <b>{user.email}</b>(으)로 로그인해 있습니다. 이 초대는 <b>{inv.email}</b>로 보낸 것이라, 로그아웃하고 그
          이메일로 로그인해야 받을 수 있습니다.
        </Notice>
      ) : (
        <AcceptInviteButton token={token} siteName={inv.site_name} />
      )}
    </>
  );
}

function Notice({ children }: { children: React.ReactNode }) {
  return <p className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">{children}</p>;
}
