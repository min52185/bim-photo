"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";

const BATCH_MS = 1500;   // 여러 장이 한꺼번에 바뀌면 모아서 한 번만 다시 읽는다
const NOTICE_MS = 4000;

/**
 * 그 현장의 사진 기록이 바뀌면 화면을 서버에서 다시 읽는다 (결정 D-45).
 * - 알림은 Supabase Realtime 이 받는 사람의 읽기 권한(RLS)으로 거른다. 감리 회원은 감리 사진의 변경만 받는다
 * - router.refresh() 는 크게 보던 사진 · 고르던 사진 · 쓰던 메모 같은 화면 상태를 그대로 두고 목록 · 숫자만 바꾼다
 * - 다른 탭을 보고 있으면 이 화면으로 돌아왔을 때 한 번 읽는다
 * - 3D 보기 옆 패널(iframe)은 바깥 화면이 알려주므로 "새 사진" 표시를 띄우지 않는다
 */
export function LiveRefresh({ siteId }: { siteId: string }) {
  const router = useRouter();
  const [notice, setNotice] = useState("");

  useEffect(() => {
    const supabase = createClient();
    const framed = window.self !== window.top;
    let added = 0;
    let waiting = false;
    let batch: ReturnType<typeof setTimeout> | undefined;
    let hide: ReturnType<typeof setTimeout> | undefined;

    const reload = () => {
      batch = undefined;
      if (document.hidden) {
        waiting = true;
        return;
      }
      waiting = false;
      router.refresh();
      if (added > 0 && !framed) {
        setNotice(`현장에 새 사진 ${added}장`);
        clearTimeout(hide);
        hide = setTimeout(() => setNotice(""), NOTICE_MS);
      }
      added = 0;
    };
    const onVisible = () => {
      if (!document.hidden && waiting) reload();
    };
    document.addEventListener("visibilitychange", onVisible);

    let channel: ReturnType<typeof supabase.channel> | undefined;
    let closed = false;
    (async () => {
      // 쿠키의 로그인을 실시간 연결에도 먼저 넘긴다 — 늦으면 로그인 안 한 사람으로 들어가 알림을 못 받는다
      await supabase.realtime.setAuth();
      if (closed) return;
      channel = supabase
        .channel(`photos:${siteId}`)
        .on("postgres_changes", { event: "*", schema: "public", table: "photos", filter: `site_id=eq.${siteId}` }, (change) => {
          if (change.eventType === "INSERT") added++;
          batch ??= setTimeout(reload, BATCH_MS);
        })
        .subscribe();
    })();

    return () => {
      closed = true;
      clearTimeout(batch);
      clearTimeout(hide);
      document.removeEventListener("visibilitychange", onVisible);
      if (channel) supabase.removeChannel(channel);
    };
  }, [router, siteId]);

  return (
    <div aria-live="polite" className="pointer-events-none fixed inset-x-0 top-3 z-50 flex justify-center px-4">
      {notice && <p className="rounded-full bg-brand px-4 py-2 text-sm font-semibold text-white shadow-card">{notice}</p>}
    </div>
  );
}
