// 3D 보기 미리 확인용 로컬 서버 (결정 D-23)
// 비밀키는 이 서버 안에서만 쓰고, 브라우저에는 보기 전용 토큰(viewables:read)만 준다 (V-06)
// 사용: node tools/aps/serve.mjs  →  브라우저에서 http://localhost:3101

import http from "node:http";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { api, credentials, getToken, readModel, here } from "./aps.mjs";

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
      // 모델 올리기 · Room 읽기 미리 확인 (결정 D-28). 시험 조각은 확인 뒤 바로 지운다
      if (pathname === "/upload-check")
        return send(res, 200, "text/html; charset=utf-8", readFileSync(join(here, "upload-check.html")));
      if (pathname === "/upload-test/start" && req.method === "POST") {
        const key = `upload-check-${Date.now()}.bin`;
        const r = await api("GET", `${objectPath(key)}?parts=1&minutesExpiration=10`, { scope: RW });
        return send(res, 200, "application/json", JSON.stringify({ key, uploadKey: r.uploadKey, url: r.urls[0] }));
      }
      if (pathname === "/upload-test/finish" && req.method === "POST") {
        const { key, uploadKey } = JSON.parse(await bodyOf(req));
        if (!/^upload-check-\d+\.bin$/.test(key)) return send(res, 400, "text/plain; charset=utf-8", "시험 조각이 아닙니다");
        const done = await api("POST", objectPath(key), { scope: RW, body: { uploadKey } });
        await api("DELETE", `/oss/v2/buckets/${bucketKey()}/objects/${encodeURIComponent(key)}`, { scope: RW });
        return send(res, 200, "application/json", JSON.stringify({ size: done.size, deleted: true }));
      }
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

const RW = "data:read data:write data:create";
const bucketKey = () => `bimphoto-${credentials().id.toLowerCase()}`.slice(0, 128);
const objectPath = (key) => `/oss/v2/buckets/${bucketKey()}/objects/${encodeURIComponent(key)}/signeds3upload`;

function bodyOf(req) {
  return new Promise((resolve, reject) => {
    let text = "";
    req.on("data", (c) => (text += c));
    req.on("end", () => resolve(text));
    req.on("error", reject);
  });
}

function send(res, status, type, body) {
  res.writeHead(status, { "Content-Type": type, "Cache-Control": "no-store" });
  res.end(body);
}
