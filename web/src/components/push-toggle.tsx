"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { createClient } from "@/lib/supabase/client";

const VAPID_PUBLIC_KEY = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ?? "";

type Support = "checking" | "ready" | "ios-install" | "unsupported" | "not-set";

const noSubscribe = () => () => {};

function support(): Support {
  if (!VAPID_PUBLIC_KEY) return "not-set";
  const canPush = "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
  if (canPush) return "ready";
  // 아이폰은 홈 화면에 추가한 뒤에만 알림을 받는다 (iOS 16.4+)
  return /iPad|iPhone|iPod/.test(navigator.userAgent) ? "ios-install" : "unsupported";
}

function keyBytes(base64: string) {
  const normal = (base64 + "=".repeat((4 - (base64.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/");
  return Uint8Array.from(atob(normal), (c) => c.charCodeAt(0));
}

const MESSAGE: Partial<Record<Support, string>> = {
  "ios-install": "아이폰은 공유 › 홈 화면에 추가 후 그 아이콘으로 열어야 긴급 알림을 받을 수 있습니다",
  unsupported: "이 브라우저는 긴급 알림을 받을 수 없습니다",
  "not-set": "긴급 알림이 아직 설정되지 않았습니다",
};

/** 이 브라우저에서 긴급 알림 받기 (W-19, 데이터 형식 18장). 폰마다 한 번 켠다 */
export function PushToggle() {
  const state = useSyncExternalStore(noSubscribe, support, () => "checking" as Support);
  const [on, setOn] = useState<boolean | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (state !== "ready") return;
    navigator.serviceWorker
      .getRegistration()
      .then((r) => r?.pushManager.getSubscription())
      .then((s) => setOn(Boolean(s)));
  }, [state]);

  async function turnOn() {
    setBusy(true);
    setError("");
    try {
      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        throw new Error("알림이 차단되어 있습니다. 브라우저 설정에서 이 사이트의 알림을 허용하세요");
      }
      const registration = await navigator.serviceWorker.register("/sw.js");
      await navigator.serviceWorker.ready;
      const subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: keyBytes(VAPID_PUBLIC_KEY),
      });
      const { endpoint, keys } = subscription.toJSON();
      const { error } = await createClient().rpc("save_push_subscription", {
        p_endpoint: endpoint,
        p_p256dh: keys?.p256dh,
        p_auth: keys?.auth,
      });
      if (error) throw new Error(error.message);
      setOn(true);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function turnOff() {
    setBusy(true);
    setError("");
    const registration = await navigator.serviceWorker.getRegistration();
    const subscription = await registration?.pushManager.getSubscription();
    if (subscription) {
      await createClient().from("push_subscriptions").delete().eq("endpoint", subscription.endpoint);
      await subscription.unsubscribe();
    }
    setOn(false);
    setBusy(false);
  }

  if (state === "checking") return null;
  return (
    <section className="flex flex-col gap-2 rounded-xl border border-slate-200 p-4 sm:flex-row sm:items-center sm:justify-between">
      <div>
        <h2 className="font-semibold">긴급 알림</h2>
        <p className="text-sm text-slate-600">
          {MESSAGE[state] ?? (on ? "이 브라우저로 긴급 사진 알림을 받습니다" : "내 팀의 긴급 사진이 올라오면 이 폰으로 바로 알려줍니다")}
        </p>
        {error && <p className="mt-1 text-sm text-red-600">{error}</p>}
      </div>
      {state === "ready" && on !== null && (
        <button
          type="button"
          disabled={busy}
          onClick={on ? turnOff : turnOn}
          className={`min-h-11 shrink-0 rounded-lg px-4 font-semibold disabled:opacity-50 ${
            on ? "border border-slate-300 hover:bg-slate-50" : "bg-brand text-white hover:opacity-90"
          }`}
        >
          {on ? "알림 끄기" : "알림 켜기"}
        </button>
      )}
    </section>
  );
}
