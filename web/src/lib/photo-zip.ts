import { zipSync, type Zippable } from "fflate";

// 여러 장 받기 (P-09). 브라우저가 저장소에서 원본을 직접 받아 zip 하나로 묶는다 —
// 사이트 서버를 지나지 않고, Revit 패널 · 3D 보기 옆 패널에서도 같게 동작한다

/** 한 번에 받는 최대 장수. 원본을 브라우저 메모리에 모으므로 너무 많으면 멈춘다 */
export const MAX_BATCH = 100;

const PARALLEL = 4;

export type ZipItem = { url: string; fileName: string };
export type ZipResult = { zip: Uint8Array; failed: string[] };

/**
 * 원본을 받아 zip으로 묶는다. JPEG는 이미 압축돼 있어 압축 없이(level 0) 넣는다 — 원본 바이트가 그대로 들어간다.
 * 일부가 실패해도 나머지로 만들고 실패한 파일 이름을 돌려준다. signal 로 취소하면 AbortError
 */
export async function zipOriginals(
  items: ZipItem[],
  onProgress: (done: number) => void,
  signal?: AbortSignal,
): Promise<ZipResult> {
  const files: Zippable = {};
  const failed: string[] = [];
  let next = 0;
  let done = 0;

  async function worker() {
    while (next < items.length) {
      const item = items[next++];
      try {
        const res = await fetch(item.url, { signal });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        files[item.fileName] = [new Uint8Array(await res.arrayBuffer()), { level: 0 }];
      } catch (e) {
        if ((e as Error).name === "AbortError") throw e;
        failed.push(item.fileName);
      }
      onProgress(++done);
    }
  }
  await Promise.all(Array.from({ length: Math.min(PARALLEL, items.length) }, worker));
  return { zip: zipSync(files), failed };
}

/** 받은 내용을 파일로 저장. 사진 한 장 받기와 같은 다운로드로 처리된다 */
export function saveAs(data: Uint8Array, fileName: string) {
  const url = URL.createObjectURL(new Blob([data.slice()], { type: "application/zip" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  a.click();
  // 바로 지우면 다운로드가 시작되기 전에 끊길 수 있다
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
