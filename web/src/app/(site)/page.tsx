import Link from "next/link";
import { BuildingDemo } from "./building-demo";

// 소개 페이지 (C-01). 로그인한 사람은 src/proxy.ts 가 내 현장으로 보낸다
export default function Home() {
  return (
    <>
      <section className="bg-gradient-to-b from-white to-concrete">
        <div className="mx-auto flex w-full max-w-6xl flex-col gap-8 px-4 pb-14 pt-10 sm:pt-14">
          <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between lg:gap-12">
            <div className="flex max-w-2xl flex-col gap-4">
              <h1 className="text-4xl font-bold leading-tight tracking-tight sm:text-5xl sm:leading-[1.15]">
                현장 사진이
                <br />
                BIM 모델의 그 방에 붙습니다
              </h1>
              <p className="text-lg leading-relaxed text-slate-700">
                QR을 찍고 사진을 올리면 위치와 작성자, 시간이 자동으로 들어갑니다. 사무실에서는 Revit이나 3D 모델에서 그
                공간을 눌러 바로 봅니다.
              </p>
            </div>
            <div className="flex shrink-0 flex-wrap gap-3">
              <Link href="/signup" className="rounded-full bg-brand px-6 py-3 font-semibold text-white shadow-card hover:bg-slate-900">
                무료로 시작하기
              </Link>
              <Link href="/login" className="gradient-ring rounded-full px-6 py-3 font-semibold hover:opacity-80">
                로그인
              </Link>
            </div>
          </div>
          <BuildingDemo />
        </div>
      </section>

      <section className="bg-concrete">
       <div className="mx-auto grid w-full max-w-6xl gap-6 px-4 pb-10 pt-4 md:grid-cols-2">
        <Steps
          title="현장에서"
          steps={[
            ["공간 입구의 QR을 찍습니다", "위치를 고를 필요가 없습니다. 30분 동안은 같은 위치로 이어서 찍습니다."],
            ["사진을 찍고 분류와 공종을 고릅니다", "시공 · 안전 · 품질 · 설비 · 감리 중에서 고르고, 메모는 필요할 때만 적습니다."],
            ["올리면 보드판이 합성됩니다", "공사명, 위치, 일시, 작성자가 자동으로 채워집니다. 원본은 그대로 보관합니다."],
            ["급한 사진은 긴급으로 올립니다", "그 분류의 팀과 현장 관리자에게 바로 알림이 가고, 누가 확인했는지 남습니다."],
          ]}
        />
        <Steps
          title="사무실에서"
          steps={[
            ["Revit에서 공간을 누릅니다", "벽이나 문을 눌러도 그 방을 찾아 패널에 사진을 보여줍니다."],
            ["Revit이 없으면 브라우저로 봅니다", "3D 모델에서 층을 고르고 방을 누르면 같은 사진이 열립니다."],
            ["동 · 호 · 기간으로 찾아 받습니다", "안전 문제가 있는 공간만 색칠해 찾고, 원본이나 보드판 사진을 여러 장 한 번에 받습니다."],
            ["감리에게는 감리 사진만 보입니다", "내용이 틀리면 이력을 남기고 고칩니다. 촬영 시각 · 위치 · 원본은 누구도 바꿀 수 없습니다."],
          ]}
        />
       </div>
      </section>

      <section className="bg-concrete px-4 pb-16">
        <div className="on-brand mx-auto flex w-full max-w-6xl flex-col gap-6 rounded-2xl bg-brand px-8 py-10 text-white shadow-card md:flex-row md:items-center md:justify-between">
          <div className="flex max-w-2xl flex-col gap-2">
            <h2 className="text-2xl font-bold">Revit 모델이 있으면 오늘 시작할 수 있습니다</h2>
            <p className="text-white/80">
              현장을 만들고 모델을 올리면 공간과 QR이 자동으로 만들어집니다. QR을 출력해 공간마다 붙이면 준비가 끝납니다.
            </p>
          </div>
          <Link href="/signup" className="shrink-0 self-start rounded-full bg-white px-6 py-3 font-semibold text-slate-900 hover:bg-signal md:self-auto">
            무료로 시작하기
          </Link>
        </div>
      </section>
    </>
  );
}

/** 실제로 차례대로 하는 일이라 번호를 붙인다 */
function Steps({ title, steps }: { title: string; steps: [string, string][] }) {
  return (
    <div className="flex flex-col gap-5 rounded-2xl bg-white p-6 shadow-card ring-1 ring-slate-200/70">
      <h2 className="self-start rounded-full bg-brand-soft px-4 py-1.5 text-base font-bold text-brand">{title}</h2>
      <ol className="flex flex-col gap-5">
        {steps.map(([head, body], i) => (
          <li key={head} className="grid grid-cols-[1.75rem_minmax(0,1fr)] gap-x-2">
            <span className="flex h-6 w-6 items-center justify-center rounded-full bg-brand-soft text-sm font-bold tabular-nums text-brand">
              {i + 1}
            </span>
            <div>
              <h3 className="font-semibold">{head}</h3>
              <p className="mt-0.5 text-sm leading-relaxed text-slate-600">{body}</p>
            </div>
          </li>
        ))}
      </ol>
    </div>
  );
}
