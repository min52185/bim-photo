"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { codeFromQr, resolveTag, saveLocation, saveSiteId } from "@/lib/field-location";
import { createClient } from "@/lib/supabase/client";

/** QR 코드로 위치를 정해 이 폰에 저장하고 사진 올리기 화면으로 (W-04, W-05) */
export function QrLanding({ code: raw }: { code: string }) {
  const router = useRouter();
  const code = codeFromQr(raw);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!code) return;
    resolveTag(createClient(), code).then((r) => {
      if (!r.ok) {
        setError(r.reason);
        return;
      }
      // QR이 가리키는 현장으로 바꾼다 — 보기 권한상 내 현장의 QR만 여기까지 온다 (D-26)
      saveSiteId(r.location.siteId);
      saveLocation(r.location);
      router.replace("/field");
    });
  }, [code, router]);

  const message = code ? error : "이 서비스의 QR이 아닙니다";
  if (!message) return <p className="text-slate-500">위치를 정하는 중…</p>;
  return (
    <div className="flex flex-col gap-3">
      <p className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">{message}</p>
      <Link href="/field" className="text-sm text-brand underline">
        사진 올리기 화면으로
      </Link>
    </div>
  );
}
