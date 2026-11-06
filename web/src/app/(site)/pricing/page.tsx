import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";

export const metadata: Metadata = {
  title: "요금제",
  description: "현장 하나에 한 달 요금. 사진 장수는 세지 않고 저장 용량으로만 나눕니다.",
};

/**
 * 요금제 (C-04, D-46). 보여주기용 — 결제 · 유료 등급 전환은 만들지 않고 유료 버튼은 "준비 중"이다 (D-25).
 * 실제로 검사하는 것은 무료 체험 한도 중 현장 3개 · 모델 하루 3번 · 사진 장당 20MB뿐이다 (데이터 형식 16장).
 * 숫자를 바꾸면 docs/business.md 6장도 같이 바꾼다
 */

type Plan = {
  name: string;
  tagline: string;
  price: string; // 숫자만. 없으면 견적
  per: string;
  storage: string;
  storageNote: string;
  model: string;
  points: string[];
  cta: "start" | "soon" | "contact";
  recommended?: boolean;
};

const plans: Plan[] = [
  {
    name: "무료 체험",
    tagline: "앱 설치 없이 오늘 시작",
    price: "0",
    per: "결제 정보 없이",
    storage: "5GB",
    storageNote: "약 1천 장",
    model: "하루 3번",
    points: ["모든 기능을 그대로", "한 사람 현장 3개까지", "구성원 수 제한 없음"],
    cta: "start",
  },
  {
    name: "Standard",
    tagline: "현장 사진 정리의 기준",
    price: "49,000",
    per: "현장 하나 · 한 달",
    storage: "300GB",
    storageNote: "약 6만 장",
    model: "하루 3번",
    points: ["QR 촬영 · 보드판 자동 합성", "찾기 · 받기 · 조치 완료 · 긴급 알림", "웹 3D 보기"],
    cta: "soon",
  },
  {
    name: "Premium",
    tagline: "사진이 BIM 모델에 붙는 현장",
    price: "99,000",
    per: "현장 하나 · 한 달",
    storage: "1TB",
    storageNote: "약 20만 장",
    model: "하루 10번",
    points: ["Standard의 모든 기능", "Revit 애드인 — 사진 패널 · 모델 준비", "감리 · 발주처 계정", "준공 ZIP 넘기기"],
    cta: "soon",
    recommended: true,
  },
  {
    name: "기업",
    tagline: "회사 전체 현장",
    price: "",
    per: "현장 수 · 보안 요구에 맞춰 견적",
    storage: "제한 없음",
    storageNote: "회사 저장소 연결",
    model: "제한 없음",
    points: ["Premium의 모든 기능", "본사 현황판", "SSO · API", "전담 매니저 · 현장 방문 교육"],
    cta: "contact",
  },
];

/** 표의 한 칸. true · false는 ✓ · — 로 그린다 */
type Cell = string | boolean;
type Row = { label: string; note?: string; cells: [Cell, Cell, Cell, Cell] };

const groups: { title: string; rows: Row[] }[] = [
  {
    title: "기본",
    rows: [
      { label: "가격", cells: ["0원", "현장당 월 4만 9천 원", "현장당 월 9만 9천 원", "도입 문의"] },
      { label: "현장", cells: ["한 사람 3개", "현장 단위", "현장 단위", "제한 없음"] },
      { label: "구성원", cells: ["제한 없음", "제한 없음", "제한 없음", "제한 없음"] },
      { label: "사진 저장", cells: ["5GB (약 1천 장)", "300GB (약 6만 장)", "1TB (약 20만 장)", "제한 없음 · 회사 저장소 연결"] },
      {
        label: "이 정도면",
        cells: ["체험용", "소규모는 공사 끝까지, 중형은 1년", "중형은 공사 끝까지, 대형은 1년 이상", "대형 · 여러 현장"],
      },
      { label: "모델 올리기", cells: ["하루 3번", "하루 3번", "하루 10번", "제한 없음"] },
    ],
  },
  {
    title: "기능",
    rows: [
      {
        label: "사진 기능",
        note: "QR 촬영 · 보드판 자동 · 분류 · 찾기 · 받기 · 조치 완료 · 긴급 알림 · 자동 새로고침",
        cells: [true, true, true, true],
      },
      { label: "웹 3D 보기", cells: [true, true, true, true] },
      { label: "Revit 애드인", note: "사진 패널 · 모델 준비", cells: [true, false, true, true] },
      { label: "감리 · 발주처 계정", cells: [true, false, true, true] },
      { label: "준공 ZIP 넘기기", cells: [false, false, true, true] },
      { label: "본사 현황판 · SSO · API", cells: [false, false, false, true] },
    ],
  },
  {
    title: "지원",
    rows: [
      {
        label: "지원",
        cells: ["온라인 안내", "메일 (영업일 24시간)", "메일 · 전화 (영업일 4시간) + 원격 교육 1회", "전담 매니저 · 현장 방문 교육"],
      },
    ],
  },
];

const services: [string, string][] = [
  ["BIM 공간 세팅 대행", "모델 준비(세대 나누기 · Room 없는 공간 만들기)와 공간 등록까지 대신 합니다"],
  ["QR 출력 · 부착 대행", "공간마다 QR 스티커를 출력해 현장에 붙입니다"],
  ["준공 사진대지 패키지", "공간별 사진대지 PDF와 원본 ZIP으로 정리해 드립니다"],
];

export default function PricingPage() {
  return (
    <>
      <section className="bg-gradient-to-b from-white to-concrete">
        <div className="mx-auto flex w-full max-w-6xl flex-col gap-10 px-4 pb-14 pt-10 sm:pt-14">
          <div className="flex max-w-3xl flex-col gap-4">
            <p className="self-start rounded-full bg-brand-soft px-4 py-1.5 text-sm font-bold text-brand">요금제</p>
            <h1 className="text-3xl font-bold leading-tight tracking-tight sm:text-4xl">
              현장 하나에 한 달 요금,
              <br />
              사진 장수는 세지 않습니다
            </h1>
            <p className="text-lg leading-relaxed text-slate-700">
              협력업체 작업자가 계속 바뀌어도 구성원 수로 요금이 늘지 않습니다. 무료 체험으로 모든 기능을 써 보고, 현장 규모에 맞는
              저장 용량을 고르세요.
            </p>
          </div>

          <ul className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
            {plans.map((p) => (
              <li key={p.name}>
                <PlanCard plan={p} />
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section className="bg-concrete px-4 pb-14">
        <div className="mx-auto flex w-full max-w-6xl flex-col gap-4">
          <h2 className="text-2xl font-bold">한눈에 비교</h2>
          {/* 폰에서는 표만 옆으로 밀어 보고, 항목 칸은 왼쪽에 붙어 있다.
              relative — 칸 안의 sr-only(absolute)가 바깥 페이지를 넓히지 않게 */}
          <div className="relative overflow-x-auto rounded-2xl bg-white shadow-card ring-1 ring-slate-200/70">
            <table className="w-full min-w-[680px] table-fixed border-collapse text-left text-sm">
              <caption className="sr-only">요금제별 가격 · 용량 · 기능 비교</caption>
              <thead>
                <tr className="border-b border-slate-200">
                  <th scope="col" className="sticky left-0 z-10 w-28 bg-white px-4 py-4 shadow-[1px_0_0_var(--color-slate-200)] font-medium text-slate-500 sm:w-48 sm:px-5">
                    <span className="sr-only">항목</span>
                  </th>
                  {plans.map((p) => (
                    <th
                      key={p.name}
                      scope="col"
                      className={`px-4 py-4 text-base font-bold ${p.recommended ? "bg-brand-soft text-brand" : ""}`}
                    >
                      {p.name}
                    </th>
                  ))}
                </tr>
              </thead>
              {groups.map((g) => (
                <tbody key={g.title}>
                  <tr>
                    <th colSpan={5} scope="colgroup" className="bg-slate-50 px-4 py-2 text-xs font-semibold tracking-wide text-slate-500 sm:px-5">
                      <span className="sticky left-4 sm:left-5">{g.title}</span>
                    </th>
                  </tr>
                  {g.rows.map((r) => (
                    <tr key={r.label} className="border-t border-slate-100 align-top">
                      <th scope="row" className="sticky left-0 z-10 bg-white px-4 py-3.5 shadow-[1px_0_0_var(--color-slate-200)] font-semibold text-slate-800 sm:px-5">
                        {r.label}
                        {r.note && <span className="mt-1 block text-xs font-normal leading-snug text-slate-500">{r.note}</span>}
                      </th>
                      {r.cells.map((c, i) => (
                        <td key={i} className={`px-4 py-3.5 text-slate-700 ${plans[i].recommended ? "bg-brand-soft/50" : ""}`}>
                          <CellValue value={c} />
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              ))}
            </table>
          </div>
        </div>
      </section>

      <section className="bg-concrete px-4 pb-14">
        <div className="mx-auto grid w-full max-w-6xl gap-4 lg:grid-cols-3">
          <div className="flex flex-col gap-3 rounded-2xl bg-white p-6 shadow-card ring-1 ring-slate-200/70">
            <h2 className="text-lg font-bold">저장 용량 추가</h2>
            <p className="text-3xl font-bold tracking-tight">
              5,000<span className="ml-1 text-base font-semibold text-slate-500">원 / 월</span>
            </p>
            <p className="text-sm text-slate-600">100GB마다. Standard · Premium에서 필요한 만큼만 더합니다. 공사가 길어져도 등급을 바꿀 필요가 없습니다.</p>
          </div>
          <div className="flex flex-col gap-4 rounded-2xl bg-white p-6 shadow-card ring-1 ring-slate-200/70 lg:col-span-2">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="text-lg font-bold">별도 서비스</h2>
              <span className="text-sm text-slate-500">한 번 · 견적</span>
            </div>
            <ul className="grid gap-4 sm:grid-cols-3">
              {services.map(([title, body]) => (
                <li key={title} className="flex flex-col gap-1 rounded-xl bg-slate-50 p-4">
                  <p className="font-semibold">{title}</p>
                  <p className="text-sm leading-relaxed text-slate-600">{body}</p>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>

      <section className="bg-concrete px-4 pb-16">
        <div className="mx-auto flex w-full max-w-6xl flex-col gap-8">
          <dl className="grid gap-x-8 gap-y-5 md:grid-cols-3">
            <Note title="왜 사람 수가 아니라 현장 단위인가요?">
              현장에는 협력업체 작업자가 계속 바뀝니다. 사람마다 요금을 받으면 &ldquo;아무나 못 쓰게&rdquo; 막게 되고, 사진이 덜
              올라옵니다.
            </Note>
            <Note title="사진 한 장은 얼마나 차지하나요?">
              원본 · 보기용 · 썸네일을 합쳐 약 5MB입니다. 원본은 줄이지 않고 그대로 보관하고, 한 장에 20MB까지 올릴 수 있습니다.
            </Note>
            <Note title="지금 결제할 수 있나요?">
              아직 결제를 받지 않습니다. 가입하면 모두 무료 체험으로 시작하고, 유료 등급은 준비 중입니다.
            </Note>
          </dl>

          <div className="on-brand flex flex-col gap-6 rounded-2xl bg-brand px-8 py-10 text-white shadow-card md:flex-row md:items-center md:justify-between">
            <div className="flex max-w-2xl flex-col gap-2">
              <h2 className="text-2xl font-bold">무료 체험으로 먼저 써 보세요</h2>
              <p className="text-white/80">현장을 만들고 Revit 모델을 올리면 공간과 QR이 자동으로 만들어집니다.</p>
            </div>
            <Link
              href="/signup"
              className="shrink-0 self-start rounded-full bg-white px-6 py-3 font-semibold text-slate-900 hover:bg-signal md:self-auto"
            >
              무료로 시작하기
            </Link>
          </div>
        </div>
      </section>
    </>
  );
}

function PlanCard({ plan: p }: { plan: Plan }) {
  return (
    <div
      className={`relative flex h-full flex-col gap-5 rounded-2xl bg-white p-6 shadow-card ${
        p.recommended ? "ring-2 ring-brand" : "ring-1 ring-slate-200/70"
      }`}
    >
      {p.recommended && (
        <span className="absolute -top-3 left-6 rounded-full bg-brand px-3 py-1 text-xs font-bold text-white">추천</span>
      )}
      <div className="flex flex-col gap-1">
        <h2 className={`text-xl font-bold ${p.recommended ? "text-brand" : ""}`}>{p.name}</h2>
        <p className="text-sm text-slate-600">{p.tagline}</p>
      </div>

      <div className="flex flex-col gap-1">
        {p.price ? (
          <p className="text-4xl font-bold tracking-tight">
            {p.price}
            <span className="ml-1 text-base font-semibold text-slate-500">{p.price === "0" ? "원" : "원 / 월"}</span>
          </p>
        ) : (
          <p className="text-3xl font-bold tracking-tight">도입 문의</p>
        )}
        <p className="text-sm text-slate-500">{p.per}</p>
      </div>

      <PlanButton cta={p.cta} />

      <div className="grid grid-cols-2 gap-2 rounded-xl bg-slate-50 p-3 text-sm">
        <div>
          <p className="text-xs text-slate-500">사진 저장</p>
          <p className="font-bold">{p.storage}</p>
          <p className="text-xs text-slate-500">{p.storageNote}</p>
        </div>
        <div>
          <p className="text-xs text-slate-500">모델 올리기</p>
          <p className="font-bold">{p.model}</p>
        </div>
      </div>

      <ul className="flex flex-col gap-2 text-sm text-slate-700">
        {p.points.map((t) => (
          <li key={t} className="flex gap-2">
            <Check className="mt-0.5 h-4 w-4 shrink-0 text-brand" />
            {t}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** 무료만 실제로 가입으로 이어진다. 유료 · 기업은 결제 · 문의 창구가 없어 "준비 중" (D-25) */
function PlanButton({ cta }: { cta: Plan["cta"] }) {
  const base = "w-full rounded-full px-5 py-2.5 text-center text-sm font-semibold";
  if (cta === "start") {
    return (
      <Link href="/signup" className={`${base} bg-brand text-white hover:bg-slate-900`}>
        무료로 시작하기
      </Link>
    );
  }
  return (
    <button type="button" disabled className={`${base} cursor-not-allowed bg-slate-100 text-slate-500`}>
      {cta === "contact" ? "도입 문의 · 준비 중" : "준비 중"}
    </button>
  );
}

function CellValue({ value }: { value: Cell }) {
  if (value === true) {
    return (
      <>
        <Check className="h-5 w-5 text-brand" />
        <span className="sr-only">있음</span>
      </>
    );
  }
  if (value === false) {
    return (
      <>
        <span aria-hidden className="text-slate-300">
          —
        </span>
        <span className="sr-only">없음</span>
      </>
    );
  }
  return <>{value}</>;
}

function Note({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5">
      <dt className="font-semibold">{title}</dt>
      <dd className="text-sm leading-relaxed text-slate-600">{children}</dd>
    </div>
  );
}

function Check({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 20 20" className={className} aria-hidden>
      <path d="M4 10.5l4 4 8-9" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
