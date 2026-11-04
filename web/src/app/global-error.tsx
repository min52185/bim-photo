"use client";

// 맨 바깥 레이아웃까지 실패했을 때. 전역 스타일이 없을 수 있어 필요한 모양만 직접 적는다
export default function GlobalError({ retry }: { retry: () => void }) {
  return (
    <html lang="ko">
      <body style={{ margin: 0, fontFamily: "sans-serif", background: "#f3f5fa", color: "#1c202b" }}>
        <title>문제가 생겼습니다 · 빔스타그램</title>
        <main style={{ maxWidth: 360, margin: "20vh auto", padding: 24, background: "#fff", borderRadius: 16, borderTop: "4px solid #2f62e6" }}>
          <h1 style={{ fontSize: 22, margin: "0 0 12px" }}>문제가 생겼습니다</h1>
          <p style={{ margin: "0 0 20px", lineHeight: 1.6 }}>
            화면을 불러오지 못했습니다. 잠시 뒤 다시 시도하세요. 올린 사진과 기록은 그대로 있습니다.
          </p>
          <button
            type="button"
            onClick={retry}
            style={{ width: "100%", padding: 12, border: 0, borderRadius: 999, background: "#2f62e6", color: "#fff", fontSize: 16 }}
          >
            다시 시도
          </button>
        </main>
      </body>
    </html>
  );
}
