// 3D 보기 미리 확인 (결정 D-23, V-05 시험판)
// .rvt 를 Autodesk 저장소(버킷)에 올리고 SVF2 로 변환한다.
// Room 이 3D 에 들어가도록 generateMasterViews 를 켠다.
//
// 사용: node tools/aps/upload-model.mjs "<.rvt 경로>" [--site SNOWDON] [--building 101]
//   --site     이 모델을 보여줄 현장 코드 (= 프로젝트 번호)
//   --building Room 에 현장사진_동이 비어 있을 때 쓸 동 (= 프로젝트 정보 › 건물 이름)

import { readFileSync } from "node:fs";
import { basename } from "node:path";
import { api, credentials, toUrn, saveModel, sleep, manifestOf, nodesOf, run } from "./aps.mjs";

const PART = 10 * 1024 * 1024; // S3 조각 크기 (5MB 이상)
const RW = "data:read data:write data:create";

run(async () => {
  let file = "";
  let site = "SNOWDON";
  let building = "101";
  const args = process.argv.slice(2);
  for (let i = 0; i < args.length; i++) {
    if (args[i] === "--site") site = args[++i];
    else if (args[i] === "--building") building = args[++i];
    else file = args[i];
  }
  if (!file) throw new Error('올릴 .rvt 경로를 주세요. 예: node tools/aps/upload-model.mjs "C:\\...\\SnowdonTowers_BIMPhoto.rvt"');
  if (/공유\s*X/i.test(basename(file)))
    throw new Error("공유가 제한된 도면은 Autodesk에 올리지 않습니다 (결정 D-23)");

  // 1. 버킷 — 앱마다 하나. 이름은 전 세계에서 겹치면 안 되어 Client ID 를 붙임
  const { id } = credentials();
  const bucketKey = `bimphoto-${id.toLowerCase()}`.slice(0, 128);
  try {
    await api("POST", "/oss/v2/buckets", {
      scope: "bucket:create bucket:read",
      body: { bucketKey, policyKey: "persistent" },
      headers: { "x-ads-region": "US" },
    });
    console.log(`버킷을 만들었습니다: ${bucketKey}`);
  } catch (e) {
    if (e.status !== 409) throw e;
    console.log(`버킷이 이미 있습니다: ${bucketKey}`);
  }

  // 2. 파일 올리기 (S3 직접 업로드: 서명된 주소를 받아 조각별로 PUT → 완료 알림)
  let data;
  try {
    data = readFileSync(file);
  } catch (e) {
    throw new Error(`파일을 읽지 못했습니다 (${e.code}). 경로를 확인하고, Revit에서 열려 있으면 닫은 뒤 다시 하세요`);
  }
  const objectKey = basename(file);
  const objPath = `/oss/v2/buckets/${bucketKey}/objects/${encodeURIComponent(objectKey)}/signeds3upload`;
  const parts = Math.ceil(data.length / PART);
  console.log(`올리기: ${objectKey} (${(data.length / 1048576).toFixed(1)} MB, ${parts}조각)`);

  let uploadKey;
  const urls = [];
  for (let first = 1; first <= parts; first += 25) {
    const q = new URLSearchParams({
      parts: String(Math.min(25, parts - first + 1)),
      firstPart: String(first),
      minutesExpiration: "60",
    });
    if (uploadKey) q.set("uploadKey", uploadKey);
    const r = await api("GET", `${objPath}?${q}`, { scope: RW });
    uploadKey = r.uploadKey;
    urls.push(...r.urls);
  }
  for (let i = 0; i < parts; i++) {
    const res = await fetch(urls[i], { method: "PUT", body: data.subarray(i * PART, (i + 1) * PART) });
    if (!res.ok) throw new Error(`조각 ${i + 1} 올리기 실패 (HTTP ${res.status})`);
    process.stdout.write(`\r  ${i + 1} / ${parts}`);
  }
  const done = await api("POST", objPath, { scope: RW, body: { uploadKey } });
  const urn = toUrn(done.objectId);
  console.log("\n올리기 완료");

  // 3. 변환 요청 — SVF2, master view(Room 포함) 생성
  await api("POST", "/modelderivative/v2/designdata/job", {
    scope: RW,
    headers: { "x-ads-force": "true" },
    body: {
      input: { urn },
      output: { formats: [{ type: "svf2", views: ["2d", "3d"], advanced: { generateMasterViews: true } }] },
    },
  });
  saveModel({ urn, bucketKey, objectKey, siteCode: site, buildingCode: building, uploadedAt: new Date().toISOString() });
  console.log("변환을 요청했습니다. Revit 모델은 보통 10 ~ 20분 걸립니다");

  // 4. 끝날 때까지 기다림
  const started = Date.now();
  for (;;) {
    await sleep(20_000);
    const minutes = Math.round((Date.now() - started) / 60_000);
    // 변환은 Autodesk 서버에서 계속되므로, 잠깐 통신이 끊겨도 다음 확인 때 이어서 본다
    const m = await manifestOf(urn).catch((e) => (e.status ? Promise.reject(e) : null));
    if (!m) continue;
    process.stdout.write(`\r  변환 중 ${m.progress} · ${minutes}분 지남      `);
    if (m.status === "success") break;
    if (m.status === "failed" || m.status === "timeout") {
      console.log(`\n변환 실패 (${m.status})`);
      for (const n of nodesOf(m))
        for (const msg of n.messages || []) console.log(`  - [${msg.type}] ${msg.code}: ${msg.message}`);
      process.exit(1);
    }
    if (minutes >= 60) {
      console.log("\n1시간이 지나도 끝나지 않았습니다. 나중에 check-model.mjs 로 다시 확인하세요");
      process.exit(1);
    }
  }
  console.log("\n\n변환 완료. 다음: node tools/aps/check-model.mjs");
});
