const PAGE = 1000; // Supabase가 한 번에 주는 최대 줄 수 (기본 설정)

/** 줄이 많아도 전부 읽는다. 페이지가 어긋나지 않게 호출하는 쪽에서 정렬을 고정한다 */
export async function readAll<T>(
  page: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>,
) {
  const all: T[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await page(from, from + PAGE - 1);
    if (error) throw new Error(`목록을 읽지 못했습니다: ${error.message}`);
    all.push(...(data ?? []));
    if ((data ?? []).length < PAGE) return all;
  }
}
