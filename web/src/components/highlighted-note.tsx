import type { ReactNode } from "react";

// 메모 속 핵심 용어를 눌러 표시한다 (저장된 글은 그대로 두고 화면에서만 칠한다)
// 위험 · 불량 · 문제 표현 → 붉은색 / 공종 · 자재 · 가설 용어 → 노란색
const ALERT_TERMS = [
  "추락", "낙하", "붕괴", "전도", "감전", "화재", "위험", "미설치", "미흡", "미달", "불량", "누락", "파손", "변형", "처짐",
  "균열", "크랙", "누수", "박락", "들뜸", "탈락", "녹슨", "녹물", "부식", "결함", "하자", "침하", "이탈", "조치 필요",
];
const WORK_TERMS = [
  "거푸집", "유로폼", "알폼", "갱폼", "동바리", "시스템동바리", "시스템비계", "비계", "작업발판", "안전난간", "난간", "개구부", "안전대",
  "안전모", "철근", "배근", "이음", "정착", "피복", "스페이서", "콘크리트", "타설", "양생", "슬래브", "기둥", "벽체", "옹벽",
  "용접", "배관", "덕트", "전선", "케이블트레이", "트레이", "단열", "방수", "미장", "타일", "도장", "조적", "방화", "스프링클러",
];

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const ALERT = new Set(ALERT_TERMS);
// 긴 말을 먼저 찾아야 "시스템동바리"가 "동바리"로 쪼개지지 않는다
const PATTERN = new RegExp(
  `(${[...ALERT_TERMS, ...WORK_TERMS].sort((a, b) => b.length - a.length).map(escape).join("|")})`,
  "g",
);

export function HighlightedNote({ text }: { text: string }) {
  const parts: ReactNode[] = [];
  let last = 0;
  for (const m of text.matchAll(PATTERN)) {
    const at = m.index ?? 0;
    if (at > last) parts.push(text.slice(last, at));
    const alert = ALERT.has(m[0]);
    parts.push(
      <mark
        key={at}
        className={`rounded px-0.5 font-semibold ${alert ? "bg-red-100 text-red-800" : "bg-amber-100 text-amber-900"}`}
      >
        {m[0]}
      </mark>,
    );
    last = at + m[0].length;
  }
  if (last < text.length) parts.push(text.slice(last));
  return <>{parts}</>;
}
