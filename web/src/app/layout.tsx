import type { Metadata, Viewport } from "next";
import { IBM_Plex_Sans_KR } from "next/font/google";
import "./globals.css";

// 글자 묶음별로 나뉘어 있어 폰에서도 화면에 쓰인 글자만 내려받는다
const plex = IBM_Plex_Sans_KR({
  weight: ["400", "500", "600", "700"],
  subsets: ["latin"],
  display: "swap",
  preload: false,
  variable: "--font-plex",
});

export const metadata: Metadata = {
  title: { default: "BIM 현장사진", template: "%s · BIM 현장사진" },
  description: "현장에서 QR을 찍고 올린 사진이 BIM 모델의 그 공간에 붙는 서비스",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
};

// 위쪽 줄(SiteHeader)은 (site)/layout.tsx 에. 사진 화면(/photos)은 Revit 패널에 들어가므로 따로 정한다
export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="ko" className={`h-full ${plex.variable}`}>
      <body className="flex min-h-full flex-col">{children}</body>
    </html>
  );
}
