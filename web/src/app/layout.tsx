import type { Metadata, Viewport } from "next";
import "./globals.css";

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
    <html lang="ko" className="h-full">
      <body className="flex min-h-full flex-col">{children}</body>
    </html>
  );
}
