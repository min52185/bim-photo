"use client";

import { BrowserQRCodeReader, type IScannerControls } from "@zxing/browser";
import { useEffect, useRef, useState, type FormEvent } from "react";

/**
 * 화면 안에서 QR 찍기 (W-03, 결정 D-16). 안드로이드 크롬 · 아이폰 사파리 모두 되도록 라이브러리(@zxing/browser)를 쓴다.
 * 카메라는 HTTPS(또는 내 컴퓨터 localhost)에서만 켜진다. 카메라가 없으면 코드 8자를 직접 넣을 수 있다
 */
export function QrScanner({ onText, onClose }: { onText: (text: string) => void; onClose: () => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let controls: IScannerControls | undefined;
    let done = false;
    const reader = new BrowserQRCodeReader();
    reader
      .decodeFromConstraints({ video: { facingMode: { ideal: "environment" } } }, video.current ?? undefined, (result) => {
        if (!result || done) return;
        done = true;
        controls?.stop();
        onText(result.getText());
      })
      .then((c) => {
        controls = c;
        if (done) c.stop();
      })
      .catch((e: Error) => {
        setError(
          !window.isSecureContext
            ? "카메라는 https 주소에서만 켜집니다. 배포한 사이트에서 여세요"
            : e.name === "NotAllowedError"
              ? "카메라 권한이 막혀 있습니다. 브라우저 주소창의 권한에서 카메라를 허용하세요"
              : e.name === "NotFoundError"
                ? "카메라를 찾지 못했습니다. 아래에 코드를 직접 넣으세요"
                : `카메라를 켜지 못했습니다 (${e.name})`,
        );
      });
    return () => {
      done = true;
      controls?.stop();
    };
  }, [onText]);

  function onManual(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const code = String(new FormData(event.currentTarget).get("code")).trim();
    if (code) onText(code);
  }

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-black text-white">
      <div className="flex items-center justify-between p-3">
        <span className="font-semibold">QR 찍기</span>
        <button type="button" onClick={onClose} className="min-h-11 rounded border border-white/40 px-3">
          닫기
        </button>
      </div>
      <div className="relative flex flex-1 items-center justify-center overflow-hidden">
        <video ref={video} className="h-full w-full object-cover" muted playsInline />
        <div className="pointer-events-none absolute h-60 w-60 rounded-2xl border-4 border-white/80" />
        {error && <p className="absolute bottom-4 mx-4 rounded-lg bg-red-600/90 p-3 text-sm">{error}</p>}
      </div>
      <form onSubmit={onManual} className="flex gap-2 p-3">
        <label className="flex flex-1 flex-col gap-1 text-sm text-white/80">
          QR 아래 코드 8자
          <input
            name="code"
            autoCapitalize="characters"
            className="rounded-lg bg-white/10 px-3 py-3 font-mono uppercase text-white"
          />
        </label>
        <button type="submit" className="rounded-lg bg-white px-4 font-semibold text-black">
          확인
        </button>
      </form>
    </div>
  );
}
