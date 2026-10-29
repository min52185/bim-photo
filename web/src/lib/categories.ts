// 문제 분류 (데이터 형식 5장, 결정 D-18 · D-19). 사진 화면 · 현장 웹이 같이 쓴다

export const SINGLE_CATEGORIES = ["시공", "안전", "품질"] as const;

// 탭 순서: 전체 › 시공 › 안전 › 품질 › 조합들. category_key 는 서버가 항상 이 순서로 만든다
export const CATEGORY_KEYS = ["시공", "안전", "품질", "시공,안전", "시공,품질", "안전,품질", "시공,안전,품질"] as const;

export type CategoryKey = (typeof CATEGORY_KEYS)[number];
export type Tab = "전체" | CategoryKey;

const isSingle = (key: string) => (SINGLE_CATEGORIES as readonly string[]).includes(key);

/** 주소의 cat 값이 탭 이름인지 (데이터 형식 12장). 아니면 전체 */
export const toTab = (value: string | undefined): Tab =>
  value && (CATEGORY_KEYS as readonly string[]).includes(value) ? (value as CategoryKey) : "전체";

/** 탭 목록과 장수. 시공 · 안전 · 품질은 0장이어도 보이고, 조합 탭은 1장 이상일 때만 (합 = 전체) */
export function tabsOf(keys: string[]): { tab: Tab; count: number }[] {
  const counts = new Map<string, number>();
  for (const k of keys) counts.set(k, (counts.get(k) ?? 0) + 1);
  return [
    { tab: "전체", count: keys.length },
    ...CATEGORY_KEYS.filter((k) => isSingle(k) || (counts.get(k) ?? 0) > 0).map((k) => ({
      tab: k,
      count: counts.get(k) ?? 0,
    })),
  ];
}

/** 탭에 들어가는 사진: category_key 가 정확히 같은 것 */
export const inTab = (tab: Tab, key: string) => tab === "전체" || key === tab;

/** 단일 분류 탭 아래 접힌 묶음: 그 분류가 섞인 조합 사진 ("안전 문제 전부"를 놓치지 않게) */
export const mixedWith = (tab: Tab, key: string) => isSingle(tab) && key !== tab && key.split(",").includes(tab);
