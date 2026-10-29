// 3D 보기 미리 확인용 로컬 서버 (결정 D-23)
// 비밀키는 이 서버 안에서만 쓰고, 브라우저에는 보기 전용 토큰(viewables:read)만 준다 (V-06)
// 사용: node tools/aps/serve.mjs  →  브라우저에서 http://localhost:3101

import http from "node:http";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { getToken, readModel, here } from "./aps.mjs";

const port = Number(process.env.PORT) || 3101;

http
  .createServer(async (req, res) => {
    try {
      const { pathname } = new URL(req.url, "http://localhost");
      if (pathname === "/")
        return send(res, 200, "text/html; charset=utf-8", readFileSync(join(here, "viewer-check.html")));
      if (pathname === "/token") {
        const t = await getToken("viewables:read");
        const expires_in = Math.floor((t.until - Date.now()) / 1000);
        return send(res, 200, "application/json", JSON.stringify({ access_token: t.access_token, expires_in }));
      }
      // Revit 패널 웹 화면 시험용 사진 화면 자리 (결정 D-24). 진짜는 11단계에 web/ 에서
      if (pathname.startsWith("/photos/"))
        return send(res, 200, "text/html; charset=utf-8", readFileSync(join(here, "photos-placeholder.html")));
      if (pathname === "/model") {
        const { urn, siteCode, buildingCode } = readModel();
        return send(res, 200, "application/json", JSON.stringify({ urn, siteCode, buildingCode }));
      }
      send(res, 404, "text/plain; charset=utf-8", "없는 주소입니다");
    } catch (e) {
      send(res, 500, "text/plain; charset=utf-8", String(e.message || e));
    }
  })
  .listen(port, "127.0.0.1", () => console.log(`3D 보기 미리 확인: http://localhost:${port}   (끄려면 Ctrl+C)`));

function send(res, status, type, body) {
  res.writeHead(status, { "Content-Type": type, "Cache-Control": "no-store" });
  res.end(body);
}
