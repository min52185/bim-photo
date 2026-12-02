// 문제 분류 (데이터 형식 5장, 결정 D-18 · D-33 · D-35 · D-49). 사진 화면 · 현장 웹 · 3D 보기가 같이 쓴다

export const SINGLE_CATEGORIES = ["시공", "안전", "품질", "설비", "감리"] as const;

export type Category = (typeof SINGLE_CATEGORIES)[number];
export type Tab = "전체" | Category;

/** 긴급 알림을 받는 팀이 있는 분류 (D-38, D-49). 감리는 팀이 아니다 */
export const TEAMS = ["시공", "안전", "품질", "설비"] as const satisfies readonly Category[];

const categoriesIn = (key: string) => key.split(",");

/** 항상 시공 → 안전 → 품질 → 설비 → 감리 순서로 */
export const inOrder = (picked: readonly Category[]) => SINGLE_CATEGORIES.filter((c) => picked.includes(c));

/** 주소의 cat 값이 탭 이름인지 (데이터 형식 12장). 아니면 전체 */
export const toTab = (value: string | undefined): Tab =>
  value && (SINGLE_CATEGORIES as readonly string[]).includes(value) ? (value as Category) : "전체";

/** 사진 한 장이 그 분류가 들어간 탭마다 들어간다. 시공,안전 사진은 [시공]과 [안전] 양쪽에 있다 */
export const inTab = (tab: Tab, key: string) => tab === "전체" || categoriesIn(key).includes(tab);

/** 탭 목록과 장수. 한 장이 여러 탭에 들어가므로 탭 합은 전체보다 클 수 있다 */
export const tabsOf = (
  keys: string[],
  categories: readonly Category[] = SINGLE_CATEGORIES,
): { tab: Tab; count: number }[] =>
  (["전체", ...categories] as const).map((tab) => ({
    tab,
    count: keys.filter((k) => inTab(tab, k)).length,
  }));
