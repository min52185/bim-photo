import { existsSync } from "node:fs";
import path from "node:path";
import type { NextConfig } from "next";

// 비밀값은 저장소 맨 위 .env.local 하나에 둔다 (tools/aps · 연결 테스트와 같이 씀).
// 이미 정해진 값은 덮어쓰지 않는다. Vercel에는 그 파일이 없으므로 대시보드의 환경 변수가 쓰인다
const rootEnv = path.resolve(process.cwd(), "..", ".env.local");
if (existsSync(rootEnv)) process.loadEnvFile(rootEnv);

// 끝에 /rest/v1 을 붙여 적은 경우도 받아 준다 (supabase/test/smoke-test.mjs 와 같음)
const supabaseUrl = (process.env.SUPABASE_URL ?? "").replace(/\/+$/, "").replace(/\/rest\/v1$/, "");

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  // 브라우저에 보내는 값은 이 세 개뿐 — Supabase 주소와 공개 키(anon / publishable), 웹 푸시 공개 키.
  // service_role · APS_CLIENT_SECRET · VAPID_PRIVATE_KEY 는 여기에 넣지 않는다 (CLAUDE.md)
  env: {
    NEXT_PUBLIC_SUPABASE_URL: supabaseUrl,
    NEXT_PUBLIC_SUPABASE_ANON_KEY: process.env.SUPABASE_ANON_KEY ?? "",
    NEXT_PUBLIC_VAPID_PUBLIC_KEY: process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ?? "",
  },
  // 알림을 받는 서비스 워커는 고치면 바로 반영되어야 한다
  async headers() {
    return [{ source: "/sw.js", headers: [{ key: "Cache-Control", value: "no-cache, no-store, must-revalidate" }] }];
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
