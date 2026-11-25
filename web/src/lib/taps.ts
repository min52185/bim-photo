/**
 * 손가락으로 "톡" 누른 것만 골라 알려준다 (D-34 보완).
 *
 * Autodesk 뷰어는 터치 기기에서 캔버스의 터치를 preventDefault 한다. 그러면 브라우저가 click 을 만들지 않아
 * (아이폰에서 확인) click 만 기다리면 폰에서 방 · 숫자를 눌러도 아무 일이 없다. 그래서 터치를 직접 본다.
 * - 뷰어보다 먼저 받도록 capture 로 듣고, 화면 돌리기를 방해하지 않게 passive 로 듣는다 (preventDefault 하지 않음)
 * - 끌기(10px 넘게 움직임) · 길게 누르기(0.5초 넘음) · 두 손가락은 화면 조작이라 뺀다
 */
export const TAP_SLOP = 10; // px
export const TAP_MS = 500;

export type TapHandler = (target: EventTarget | null, clientX: number, clientY: number) => void;

export function listenTaps(el: HTMLElement, onTap: TapHandler): () => void {
  let start: { x: number; y: number; t: number } | null = null;

  const onStart = (e: TouchEvent) => {
    const t = e.touches[0];
    start = e.touches.length === 1 && t ? { x: t.clientX, y: t.clientY, t: e.timeStamp } : null;
  };
  const onMove = (e: TouchEvent) => {
    const t = e.touches[0];
    if (!start) return;
    if (e.touches.length !== 1 || !t || Math.hypot(t.clientX - start.x, t.clientY - start.y) > TAP_SLOP) start = null;
  };
  const onEnd = (e: TouchEvent) => {
    const s = start;
    start = null;
    const t = e.changedTouches[0];
    if (!s || !t || e.touches.length > 0) return;
    if (Math.hypot(t.clientX - s.x, t.clientY - s.y) > TAP_SLOP || e.timeStamp - s.t > TAP_MS) return;
    onTap(e.target, t.clientX, t.clientY);
  };
  const onCancel = () => {
    start = null;
  };

  const opts = { capture: true, passive: true } as const;
  el.addEventListener("touchstart", onStart, opts);
  el.addEventListener("touchmove", onMove, opts);
  el.addEventListener("touchend", onEnd, opts);
  el.addEventListener("touchcancel", onCancel, opts);
  return () => {
    el.removeEventListener("touchstart", onStart, opts);
    el.removeEventListener("touchmove", onMove, opts);
    el.removeEventListener("touchend", onEnd, opts);
    el.removeEventListener("touchcancel", onCancel, opts);
  };
}
