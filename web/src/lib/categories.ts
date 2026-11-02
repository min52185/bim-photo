// 문제 분류 (데이터 형식 5장, 결정 D-18 · D-33). 사진 화면 · 현장 웹이 같이 쓴다

export const SINGLE_CATEGORIES = ["시공", "안전", "품질"] as const;

export type Category = (typeof SINGLE_CATEGORIES)[number];
export type Tab = "전체" | Category;

const categoriesIn = (key: string) => key.split(",");

/** 주소의 cat 값이 탭 이름인지 (데이터 형식 12장). 아니면 전체 */
export const toTab = (value: string | undefined): Tab =>
  value && (SINGLE_CATEGORIES as readonly string[]).includes(value) ? (value as Category) : "전체";

/** 사진 한 장이 그 분류가 들어간 탭마다 들어간다. 시공,안전 사진은 [시공]과 [안전] 양쪽에 있다 */
export const inTab = (tab: Tab, key: string) => tab === "전체" || categoriesIn(key).includes(tab);

/** 탭 목록과 장수. 한 장이 여러 탭에 들어가므로 탭 합은 전체보다 클 수 있다 */
export const tabsOf = (keys: string[]): { tab: Tab; count: number }[] =>
  (["전체", ...SINGLE_CATEGORIES] as const).map((tab) => ({
    tab,
    count: keys.filter((k) => inTab(tab, k)).length,
  }));
