// 3D 모델 올리기 (결정 D-23 · D-28, V-05 개발 · 예비용)
// .rvt 를 Autodesk 저장소(버킷)에 올리고 SVF2 로 변환한다.
// Room 이 3D 에 들어가도록 generateMasterViews 를 켠다.
//
// 사용: node tools/aps/upload-model.mjs "<.rvt 경로>" [--site SNOWDON] [--building 101] [--register]
//   --site     이 모델을 보여줄 현장 코드 (= 프로젝트 번호)
//   --building Room 에 현장사진_동이 비어 있을 때 쓸 동 (= 프로젝트 정보 › 건물 이름)
//   --register 서버의 models 표에도 등록한다 — 현장 관리자로 로그인해 한 줄 넣고, 파일 이름을
//              {site_id}_{model_id}.rvt 로 올리고, 변환이 끝나면 그 현장의 3D 모델로 정한다 (데이터 형식 15장).
//              관리자 웹의 모델 올리기(V-07)와 같은 일을 스크립트로 한다. 현장당 하루 3번 한도가 적용된다

import { readFileSync } from "node:fs";
import { basename } from "node:path";
import { randomUUID } from "node:crypto";
import { api, credentials, toUrn, saveModel, sleep, manifestOf, nodesOf, run } from "./aps.mjs";
import { insertModel, signInAdmin, siteByCode, updateModel } from "./supabase.mjs";

const PART = 10 * 1024 * 1024; // S3 조각 크기 (5MB 이상)
const RW = "data:read data:write data:create";

run(async () => {
  let file = "";
  let site = "SNOWDON";
  let building = "101";
  let register = false;
  const args = process.argv.slice(2);
  for (let i = 0; i < args.length; i++) {
    if (args[i] === "--site") site = args[++i];
    else if (args[i] === "--building") building = args[++i];
    else if (args[i] === "--register") register = true;
    else file = args[i];
  }
  if (!file) throw new Error('올릴 .rvt 경로를 주세요. 예: node tools/aps/upload-model.mjs "C:\\...\\SnowdonTowers_BIMPhoto.rvt"');
  if (/공유\s*X/i.test(basename(file)))
    throw new Error("공유가 제한된 도면은 Autodesk에 올리지 않습니다 (결정 D-23)");

  let data;
  try {
    data = readFileSync(file);
  } catch (e) {
    throw new Error(`파일을 읽지 못했습니다 (${e.code}). 경로를 확인하고, Revit에서 열려 있으면 닫은 뒤 다시 하세요`);
  }

  // 0. (--register) 서버에 한 줄 — 관리자인지 · 하루 한도는 서버가 검사한다
  let session, model;
  let objectKey = basename(file);
  if (register) {
    session = await signInAdmin();
    const s = await siteByCode(session, site);
    const id = randomUUID();
    objectKey = `${s.id}_${id}.rvt`;
    model = await insertModel(session, {
      id,
      site_id: s.id,
      name: basename(file),
      default_building_code: building,
      object_key: objectKey,
    });
    console.log(`서버에 등록: ${s.code} 현장 모델 ${id} (올리는 중) — ${session.email}`);
  }
  const fail = async (message) => {
    if (model) await updateModel(session, model.id, { status: "failed", error: message }).catch(() => {});
    throw new Error(message);
  };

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
    if (e.status !== 409) await fail(e.message);
    console.log(`버킷이 이미 있습니다: ${bucketKey}`);
  }

  // 2. 파일 올리기 (S3 직접 업로드: 서명된 주소를 받아 조각별로 PUT → 완료 알림)
  const objPath = `/oss/v2/buckets/${bucketKey}/objects/${encodeURIComponent(objectKey)}/signeds3upload`;
  const parts = Math.ceil(data.length / PART);
  console.log(`올리기: ${objectKey} (${(data.length / 1048576).toFixed(1)} MB, ${parts}조각)`);

  let urn;
  try {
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
    urn = toUrn(done.objectId);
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
  } catch (e) {
    await fail(e.message);
  }
  if (model) await updateModel(session, model.id, { aps_urn: urn, status: "translating", progress: 0 });
  saveModel({ urn, bucketKey, objectKey, siteCode: site, buildingCode: building, modelId: model?.id, uploadedAt: new Date().toISOString() });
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
    const percent = Number.parseInt(m.progress, 10);
    if (model && Number.isFinite(percent)) await updateModel(session, model.id, { progress: Math.min(percent, 99) }).catch(() => {});
    if (m.status === "success") break;
    if (m.status === "failed" || m.status === "timeout") {
      const why = nodesOf(m)
        .flatMap((n) => n.messages || [])
        .map((msg) => `[${msg.type}] ${msg.code}: ${msg.message}`);
      console.log(`\n변환 실패 (${m.status})`);
      for (const w of why) console.log(`  - ${w}`);
      await fail(`변환 실패 (${m.status}) ${why[0] ?? ""}`.trim());
    }
    if (minutes >= 60) await fail("1시간이 지나도 변환이 끝나지 않았습니다. 나중에 check-model.mjs 로 다시 확인하세요");
  }

  // 5. (--register) 이 현장의 3D 모델로 — 이전 모델은 서버가 자동으로 내린다
  if (model) {
    session = await signInAdmin(); // 변환을 기다리는 사이 로그인이 만료됐을 수 있어 다시
    await updateModel(session, model.id, { status: "ready", progress: 100, active: true });
    console.log(`\n\n변환 완료 — ${site} 현장의 3D 모델로 정했습니다 (models ${model.id})`);
  } else {
    console.log("\n\n변환 완료. 다음: node tools/aps/check-model.mjs");
  }
});
