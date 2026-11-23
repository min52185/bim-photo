import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { LiveRefresh } from "@/components/live-refresh";
import { SiteHeader } from "@/components/site-header";
import { requireUser } from "@/lib/auth";
import { loadPhotoScreen, SCOPE_LABEL, type PhotoScreen as Screen, type Scope } from "@/lib/photos";
import { categoriesFor } from "@/lib/roles";
import { FindBar } from "./find-bar";
import { PhotoBrowser } from "./photo-browser";
import { SwitchAccount } from "./switch-account";

export const metadata: Metadata = { title: "사진" };

// 사진 화면 (P-01 ~ P-09). 주소 /photos/{현장 코드}?b={동}&r={Room 번호}&scope=space&embed=1 (데이터 형식 12장)
// Revit 패널과 3D 보기 옆 패널이 같이 띄운다 (D-24). embed=1 이면 위쪽 줄 없이 좁은 패널 모양 (P-07)
export default function PhotosPage({ params, searchParams }: PageProps<"/photos/[site]">) {
  return (
    <Suspense fallback={<p className="p-4 text-sm text-slate-500">사진을 불러오는 중…</p>}>
      <PhotoScreen params={params} searchParams={searchParams} />
    </Suspense>
  );
}

const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

async function PhotoScreen({ params, searchParams }: Pick<PageProps<"/photos/[site]">, "params" | "searchParams">) {
  const { site: siteCode } = await params;
  const query = await searchParams;
  const b = first(query.b);
  const r = first(query.r);
  const scope = first(query.scope);
  const embed = first(query.embed) === "1";
  // 찾기 조건 (P-12)
  const level = first(query.level);
  const unit = first(query.unit);
  const from = first(query.from);
  const to = first(query.to);
  // 처음 열 분류 탭 · 걸러 보기 (3D 보기에서 고른 조건, D-29)
  const initial = { cat: first(query.cat), status: first(query.status), work: first(query.work) };
  const keep = { ...initial, embed: embed ? "1" : undefined };

  // 범위를 바꿔도 동 · Room 번호 · 기간 · 처음 조건 · 패널 모양은 그대로 둔다 (다시 좁힐 수 있게)
  const hrefFor = (s: string | undefined) => {
    const q = Object.entries({ b, r, level, unit, from, to, scope: s, ...keep }).filter(
      (e): e is [string, string] => Boolean(e[1]),
    );
    return `/photos/${encodeURIComponent(siteCode)}?${new URLSearchParams(q)}`;
  };
  const user = await requireUser(hrefFor(scope));

  const screen = await loadPhotoScreen(siteCode, user.id, { b, r, scope, level, unit, from, to });

  return (
    <>
      {!embed && <SiteHeader />}
      <main className={`mx-auto flex w-full flex-1 flex-col gap-4 ${embed ? "p-3" : "max-w-6xl px-4 py-6"}`}>
        {screen.kind === "ok" ? (
          <>
            {/* 새 사진 · 조치 완료 · 고치기 · 취소를 새로고침 없이 받는다 (D-45) */}
            <LiveRefresh siteId={screen.site.id} />
            <Breadcrumb screen={screen} hrefFor={hrefFor} />
            {/* 방을 눌러 들어오면 넓혀 보기, 아니면 찾기 줄로 좁힌다 */}
            {screen.space && (
              <nav className="flex flex-wrap gap-1.5" aria-label="범위">
                {screen.scopes.map((s) => (
                  <Link
                    key={s}
                    href={hrefFor(s)}
                    className={`inline-flex min-h-11 items-center rounded-full border px-3 text-sm ${
                      s === screen.scope ? "border-brand bg-brand text-white" : "border-slate-300 hover:bg-slate-50"
                    }`}
                  >
                    {SCOPE_LABEL[s]}
                  </Link>
                ))}
              </nav>
            )}
            <FindBar siteCode={screen.site.code} find={screen.find} keep={keep} open={!embed} />
            <PhotoBrowser
              photos={screen.photos}
              showSpace={screen.scope !== "space"}
              initial={{ ...initial, photo: first(query.photo) }}
              zipName={`${screen.site.code}_사진`}
              categories={categoriesFor(screen.role)}
              me={{ id: user.id, name: user.name, role: screen.role }}
              siteName={screen.site.name}
              embedded={embed}
            />
            {screen.truncated && (
              <p className="text-xs text-slate-500">최근 300장만 보여줍니다. 찾기로 범위나 기간을 좁혀 보세요.</p>
            )}
          </>
        ) : (
          <NotFound screen={screen} email={user.email} nextPath={hrefFor(scope)} />
        )}
      </main>
    </>
  );
}

type Ok = Extract<Screen, { kind: "ok" }>;

/** 현장 › 동 › 층 › 호 › 공간. 단계를 누르면 그 범위로 넓어진다 (P-02) */
function Breadcrumb({ screen, hrefFor }: { screen: Ok; hrefFor: (s: Scope) => string }) {
  const { site, building, space, scope } = screen;
  const steps: { scope: Scope; label: string }[] = [
    { scope: "site", label: site.name },
    ...(building ? [{ scope: "building" as const, label: building.name }] : []),
    ...(space?.level ? [{ scope: "level" as const, label: space.level }] : []),
    ...(space?.unit ? [{ scope: "unit" as const, label: `${space.unit}호` }] : []),
    ...(space ? [{ scope: "space" as const, label: space.name }] : []),
  ];
  return (
    <ol className="flex flex-wrap items-center gap-1 text-sm">
      {steps.map((step, i) => (
        <li key={step.scope} className="flex items-center gap-1">
          {i > 0 && <span className="text-slate-400">›</span>}
          {step.scope === scope ? (
            <span className="font-semibold">{step.label}</span>
          ) : (
            <Link href={hrefFor(step.scope)} className="text-slate-600 underline-offset-2 hover:underline">
              {step.label}
            </Link>
          )}
        </li>
      ))}
    </ol>
  );
}

/**
 * 찾지 못한 이유 (데이터 형식 12장). 다른 현장이 있는지는 알려주지 않는다 (D-26).
 * 현장을 못 찾으면 지금 계정과 [다른 계정으로 로그인]을 보여준다 — 패널에 다른 계정이 남아 있을 때 (P-17)
 */
function NotFound({ screen, email, nextPath }: { screen: Exclude<Screen, Ok>; email: string; nextPath: string }) {
  const message =
    screen.kind === "no-site"
      ? `등록되지 않았거나 볼 권한이 없는 현장입니다 (${screen.siteCode})`
      : screen.kind === "no-building"
        ? `서버에 등록되지 않은 동입니다 (${screen.buildingCode}동). Revit 프로젝트 정보의 건물 이름이 등록한 동과 같은지 확인하세요`
        : `서버에 등록되지 않은 공간입니다 (${screen.buildingCode}동 ${screen.roomNumber}). 관리자 웹에서 공간 등록을 다시 하세요`;
  return (
    <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
      <p>{message}</p>
      {screen.kind === "no-site" && (
        <>
          <p className="mt-2 text-amber-800">다른 계정으로 로그인했거나, 그 현장의 구성원이 아닐 수 있습니다.</p>
          <SwitchAccount email={email} nextPath={nextPath} />
        </>
      )}
    </div>
  );
}
