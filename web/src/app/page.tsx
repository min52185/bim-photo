import Link from "next/link";

// 소개 페이지 (C-01). 로그인한 사람은 src/proxy.ts 가 내 현장으로 보낸다.
// 문구 · 화면 예시는 14단계에서 다듬는다
export default function Home() {
  return (
    <div className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-12 px-4 py-14">
      <section className="flex flex-col gap-5">
        <p className="text-sm font-semibold text-brand">건설 현장 사진 · BIM 연결</p>
        <h1 className="text-3xl font-bold leading-snug sm:text-4xl">
          QR 한 번 찍고 올린 사진이
          <br />
          BIM 모델의 그 공간에 붙습니다
        </h1>
        <p className="max-w-xl text-slate-600">
          위치 · 작성자 · 공사명 · 시간은 자동으로 들어갑니다. 사람은 분류 · 공종 · 메모만 고르면 됩니다. 사무실에서는
          Revit이나 브라우저의 3D 모델에서 공간을 눌러 사진을 봅니다.
        </p>
        <div className="flex flex-wrap gap-3">
          <Link href="/signup" className="rounded-lg bg-brand px-5 py-3 font-semibold text-white hover:opacity-90">
            무료로 시작하기
          </Link>
          <Link href="/login" className="rounded-lg border border-slate-300 px-5 py-3 font-semibold hover:bg-slate-50">
            로그인
          </Link>
        </div>
      </section>

      <section className="grid gap-4 sm:grid-cols-3">
        {[
          ["현장", "폰으로 공간 입구의 QR을 찍고 촬영 → 분류 · 공종 · 메모 → 올리기. 보드판은 자동 합성"],
          ["사무실", "Revit에서 그 공간의 벽이든 문이든 클릭하면 패널에 사진. 범위 · 분류로 걸러 보기"],
          ["어디서나", "Revit이 없어도 브라우저 3D 보기에서 층만 골라 공간을 누르면 같은 사진"],
        ].map(([title, body]) => (
          <div key={title} className="rounded-xl border border-slate-200 p-5">
            <h2 className="mb-2 font-semibold">{title}</h2>
            <p className="text-sm text-slate-600">{body}</p>
          </div>
        ))}
      </section>

      <p className="text-sm text-slate-500">
        가입하고 현장을 만든 뒤 Revit 모델을 올리면 공간과 QR이 준비됩니다.{" "}
        <Link href="/pricing" className="underline">
          요금제 보기
        </Link>
      </p>
    </div>
  );
}
