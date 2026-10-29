import type { Metadata } from "next";
import { Suspense } from "react";
import { QrLanding } from "./qr-landing";

export const metadata: Metadata = { title: "QR" };

// QR 주소 /q/{code} — 폰 기본 카메라로 찍었을 때 열린다 (W-05, 데이터 형식 6장).
// 로그인 안 했으면 src/proxy.ts 가 로그인 화면을 거쳐 이 주소로 돌려보낸다. 위치를 정하고 사진 올리기로 간다
export default function QrPage({ params }: PageProps<"/q/[code]">) {
  return (
    <div className="mx-auto w-full max-w-md px-4 py-10">
      <Suspense fallback={<p className="text-slate-500">QR을 확인하는 중…</p>}>
        {params.then(({ code }) => (
          <QrLanding code={code} />
        ))}
      </Suspense>
    </div>
  );
}
