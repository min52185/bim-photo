import { ImageResponse } from "next/og";

// 앱 아이콘 — 홈 화면에 추가했을 때 (W-16). 글꼴을 따로 싣지 않으려고 영문 글자만 쓴다
export const size = { width: 512, height: 512 };
export const contentType = "image/png";

export default function Icon() {
  return new ImageResponse(<Mark size={512} />, size);
}

export function Mark({ size: s }: { size: number }) {
  return (
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        background: "#2f62e6",
        color: "white",
        fontSize: s * 0.3,
        fontWeight: 800,
        letterSpacing: -s * 0.01,
      }}
    >
      BIM
      <div style={{ marginTop: s * 0.04, width: s * 0.16, height: s * 0.16, borderRadius: s, background: "#f97316" }} />
    </div>
  );
}
