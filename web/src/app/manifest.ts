import type { MetadataRoute } from "next";

// 홈 화면에 추가 (W-16) — 설치 없이 앱처럼 아이콘으로 열면 바로 사진 올리기 화면
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "BIM 현장사진",
    short_name: "현장사진",
    description: "QR을 찍고 올린 현장 사진이 BIM 모델의 그 공간에 붙습니다",
    start_url: "/field",
    display: "standalone",
    background_color: "#ffffff",
    theme_color: "#14532d",
    icons: [{ src: "/icon", sizes: "512x512", type: "image/png", purpose: "any" }],
  };
}
