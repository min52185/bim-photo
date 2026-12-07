// 보드판 합성과 3종 사진 만들기 (W-12 · W-14, 데이터 형식 3 · 4장, 결정 D-09)
// 원본은 촬영 그대로 두고, 표시용(긴 변 1920px) · 썸네일(긴 변 400px)에만 보드판을 그린다. JPEG 품질 0.8

export type Board = {
  siteName: string; // 공사명
  location: string; // 위치
  categories: string; // 구분 — "시공 · 안전" (항상 시공 → 안전 → 품질 → 설비 → 감리)
  workType: string; // 공종
  note: string; // 내용
  takenAt: Date; // 일시
  author: string; // 작성자
};

const KST = new Intl.DateTimeFormat("ko-KR", {
  timeZone: "Asia/Seoul",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

/** "2026-10-29 14:32" */
export function boardTime(d: Date) {
  const p = Object.fromEntries(KST.formatToParts(d).map((x) => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day} ${p.hour}:${p.minute}`;
}

const FONT = `"Malgun Gothic", "Apple SD Gothic Neo", "Noto Sans KR", sans-serif`;

/** 사진을 읽는다. 요즘 브라우저는 그릴 때 사진의 회전 정보(EXIF)를 반영한다 */
export async function loadImage(file: Blob) {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    return img;
  } finally {
    // decode 가 끝나면 그림은 메모리에 있다
    setTimeout(() => URL.revokeObjectURL(url), 0);
  }
}

/** 긴 변을 maxSide 로 줄이고 보드판을 그린 JPEG */
export async function renderWithBoard(img: HTMLImageElement, maxSide: number, board: Board): Promise<Blob> {
  const scale = Math.min(1, maxSide / Math.max(img.naturalWidth, img.naturalHeight));
  const w = Math.round(img.naturalWidth * scale);
  const h = Math.round(img.naturalHeight * scale);
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d")!;
  ctx.drawImage(img, 0, 0, w, h);
  drawBoard(ctx, w, h, board);
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("사진을 만들지 못했습니다"))), "image/jpeg", 0.8),
  );
}

/** 긴 변을 maxSide 로 줄인 JPEG (보드판 없음). AI 에게 보여 줄 사진용 */
export async function renderPlain(img: HTMLImageElement, maxSide: number): Promise<Blob> {
  const scale = Math.min(1, maxSide / Math.max(img.naturalWidth, img.naturalHeight));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(img.naturalWidth * scale);
  canvas.height = Math.round(img.naturalHeight * scale);
  canvas.getContext("2d")!.drawImage(img, 0, 0, canvas.width, canvas.height);
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("사진을 만들지 못했습니다"))), "image/jpeg", 0.8),
  );
}

/** 왼쪽 아래 표 모양 보드판 — 공사명 · 위치 · 구분 · 공종 · 내용 · 일시 · 작성자 (데이터 형식 4장) */
function drawBoard(ctx: CanvasRenderingContext2D, w: number, h: number, b: Board) {
  const rows: [string, string][] = [
    ["공사명", b.siteName],
    ["위치", b.location],
    ["구분", b.categories],
    ["공종", b.workType],
    ["내용", b.note || "—"],
    ["일시", boardTime(b.takenAt)],
    ["작성자", b.author],
  ];
  // 크기는 사진의 짧은 변 기준 — 보드판 높이가 짧은 변의 약 20% (2026-10-29, 35%는 너무 크다는 의견으로 줄임)
  const short = Math.min(w, h);
  const font = Math.max(7, Math.round(short * 0.02));
  const pad = Math.round(font * 0.45);
  const rowH = Math.round(font * 1.45);
  const keyW = Math.round(font * 3.6);
  const boardW = Math.min(Math.round(w * (w >= h ? 0.42 : 0.62)), Math.round(font * 22));
  const boardH = rowH * rows.length;
  const x = Math.round(short * 0.025);
  const y = h - boardH - x;

  ctx.save();
  ctx.fillStyle = "rgba(255,255,255,0.93)";
  ctx.fillRect(x, y, boardW, boardH);
  ctx.fillStyle = "#14532d"; // 진한 초록 — 현장 보드판 느낌
  ctx.fillRect(x, y, keyW, boardH);
  ctx.strokeStyle = "#14532d";
  ctx.lineWidth = Math.max(1, Math.round(font * 0.08));
  ctx.strokeRect(x, y, boardW, boardH);
  ctx.textBaseline = "middle";

  rows.forEach(([key, value], i) => {
    const cy = y + rowH * i + rowH / 2;
    if (i > 0) {
      ctx.beginPath();
      ctx.moveTo(x, y + rowH * i);
      ctx.lineTo(x + boardW, y + rowH * i);
      ctx.stroke();
    }
    ctx.font = `bold ${font}px ${FONT}`;
    ctx.fillStyle = "#ffffff";
    ctx.fillText(key, x + pad, cy, keyW - pad * 2);
    ctx.font = `${font}px ${FONT}`;
    ctx.fillStyle = "#111827";
    ctx.fillText(fit(ctx, value, boardW - keyW - pad * 2), x + keyW + pad, cy);
  });
  ctx.restore();
}

// 칸보다 길면 뒤를 "…"로 줄인다
function fit(ctx: CanvasRenderingContext2D, text: string, width: number) {
  if (ctx.measureText(text).width <= width) return text;
  let s = text;
  while (s.length > 1 && ctx.measureText(s + "…").width > width) s = s.slice(0, -1);
  return s + "…";
}
