// 3D 보기 미리 확인 — 변환 결과에 층 정보와 Room 속성(번호 · 현장사진_*)이 들어갔는지 본다 (결정 D-23)
// 사용: node tools/aps/check-model.mjs   (upload-model.mjs 로 마지막에 올린 모델을 확인)

import { writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { api, readModel, manifestOf, nodesOf, sleep, run } from "./aps.mjs";

const scope = "data:read";
const DEMO_ROOMS = ["308-01", "308-02", "309-01", "309-02", "302"]; // 6단계에서 준비한 시연 공간
const results = [];
const check = (label, ok, detail = "") => {
  results.push(ok);
  console.log(`  ${ok ? "✅" : "❌"} ${label}${detail ? `  (${detail})` : ""}`);
};

run(async () => {
  const { urn, siteCode, buildingCode, objectKey } = readModel();
  const md = `/modelderivative/v2/designdata/${urn}`;
  console.log(`모델: ${objectKey} · 현장 ${siteCode} · 기본 동 ${buildingCode}\n`);

  // 1. 변환 결과 목록
  console.log("[변환]");
  const manifest = await manifestOf(urn);
  if (!manifest) throw new Error("변환 결과가 아직 없습니다. 잠시 뒤 다시 실행하세요");
  check("변환 완료", manifest.status === "success", `${manifest.status} ${manifest.progress}`);
  const nodes = nodesOf(manifest);
  const views3d = nodes.filter((n) => n.type === "geometry" && n.role === "3d");
  const masters = views3d.filter((n) => n.isMasterView);
  console.log(`     3D 뷰 ${views3d.length}개: ${views3d.map((v) => v.name + (v.isMasterView ? "(master)" : "")).join(", ")}`);
  check("master view 있음 — Room 이 3D 에 들어감", masters.length > 0);

  // 2. 층 정보 (뷰어의 층 고르기 기능이 쓰는 AECModelData.json)
  console.log("\n[층 정보 — V-02 층 고르기]");
  const aecNode = nodes.find((n) => n.role === "Autodesk.AEC.ModelData" || /AECModelData\.json$/i.test(n.urn || ""));
  check("층 정보 파일(AECModelData) 있음", !!aecNode);
  if (aecNode) {
    const aec = await downloadDerivative(md, aecNode.urn);
    const levels = aec.levels || [];
    check("층 목록", levels.length > 0, `${levels.length}개`);
    for (const l of levels) console.log(`     ${l.name}  (높이 ${Number(l.elevation).toFixed(2)})`);
  }

  // 3. Room 속성 (뷰어에서 방을 누르면 읽을 값)
  console.log("\n[Room 속성 — V-03 공간 클릭]");
  const meta = await api("GET", `${md}/metadata`, { scope });
  const views = meta.data.metadata.filter((v) => v.role === "3d");
  const targets = views.filter((v) => v.isMasterView);
  let found = [];
  let firstRoom = null;
  let viewName = "";
  for (const v of targets.length ? targets : views) {
    const collection = await propertiesOf(md, v.guid);
    const rooms = collection.filter((o) => keysOf(o).some((x) => x.k.startsWith("현장사진_")));
    if (rooms.length > found.length) {
      found = rooms;
      firstRoom = rooms[0];
      viewName = v.name;
      const file = join(tmpdir(), `bimphoto-props-${v.guid}.json`);
      writeFileSync(file, JSON.stringify(collection));
      console.log(`     전체 속성 저장: ${file}`);
    }
  }
  check("현장사진_* 매개변수가 붙은 Room", found.length > 0, `${found.length}개, 뷰 "${viewName}"`);
  if (!firstRoom) return summary();

  // 속성 이름이 어느 그룹 · 어떤 키로 나오는지 (data-model.md 13장에 적을 값)
  const where = (names) => {
    const hit = keysOf(firstRoom).find((x) => names.includes(x.k));
    return hit ? `그룹 "${hit.g}" › "${hit.k}"` : "못 찾음";
  };
  console.log(`     Room 번호      : ${where(["Number", "번호"])}`);
  console.log(`     Room 이름      : ${where(["Name", "이름"])}`);
  console.log(`     레벨           : ${where(["Level", "레벨"])}`);
  for (const k of ["현장사진_동", "현장사진_호", "현장사진_공간종류"]) console.log(`     ${k.padEnd(12)}: ${where([k])}`);

  const rows = found.map((o) => ({
    number: valueOf(o, ["Number", "번호"]),
    name: valueOf(o, ["Name", "이름"]),
    level: valueOf(o, ["Level", "레벨"]),
    dong: valueOf(o, ["현장사진_동"]),
    ho: valueOf(o, ["현장사진_호"]),
    kind: valueOf(o, ["현장사진_공간종류"]),
  }));
  const filled = rows.filter((r) => r.ho || r.kind);
  console.log(`\n     호 · 공간종류가 입력된 Room ${filled.length}개`);
  console.log("     번호       이름            레벨        동     호     공간종류");
  for (const r of filled)
    console.log(`     ${r.number.padEnd(10)} ${r.name.padEnd(14)} ${r.level.padEnd(10)} ${(r.dong || "-").padEnd(6)} ${(r.ho || "-").padEnd(6)} ${r.kind}`);

  const numbers = new Set(rows.map((r) => r.number));
  const missing = DEMO_ROOMS.filter((n) => !numbers.has(n));
  check("시연 공간 5개가 보임", missing.length === 0, missing.length ? `없음: ${missing.join(", ")}` : DEMO_ROOMS.join(", "));
  const r308 = rows.find((r) => r.number === "308-02");
  check(
    "308-02 → 사진 화면 주소",
    !!r308,
    r308 ? `/photos/${siteCode}?b=${r308.dong || buildingCode}&r=308-02  (${r308.name} · ${r308.kind})` : ""
  );
  summary();
});

function summary() {
  const ok = results.filter(Boolean).length;
  console.log(`\n결과: ${ok} / ${results.length}`);
  console.log(ok === results.length
    ? "3D 보기에 필요한 정보가 모두 들어 있습니다. 다음: node tools/aps/serve.mjs 로 뷰어에서 확인"
    : "빠진 것이 있습니다. ❌ 항목을 보고 결정 D-23 대안(IFC)도 생각해 보세요");
}

/** 속성 전체 (큰 모델은 서버가 정리하는 동안 202 → 기다렸다 다시) */
async function propertiesOf(md, guid) {
  for (let i = 0; i < 60; i++) {
    const res = await api("GET", `${md}/metadata/${guid}/properties?forceget=true`, { scope, raw: true });
    if (res.status === 202) {
      await sleep(5_000);
      continue;
    }
    const text = await res.text();
    if (!res.ok) throw new Error(`속성 받기 실패 (HTTP ${res.status}): ${text.slice(0, 300)}`);
    return JSON.parse(text).data.collection;
  }
  throw new Error("속성 정리가 5분 안에 끝나지 않았습니다. 잠시 뒤 다시 실행하세요");
}

/** 변환 결과 안의 파일 하나 받기. 직접 받기가 안 되면 서명된 쿠키 방식으로 */
async function downloadDerivative(md, derivativeUrn) {
  const path = `${md}/manifest/${encodeURIComponent(derivativeUrn)}`;
  const direct = await api("GET", path, { scope, raw: true });
  if (direct.ok) return JSON.parse(await direct.text());
  const res = await api("GET", `${path}/signedcookies`, { scope, raw: true });
  if (!res.ok) throw new Error(`층 정보 받기 실패 (HTTP ${direct.status} / ${res.status})`);
  const info = await res.json();
  const cookie = res.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ");
  const file = await fetch(info.url, { headers: { Cookie: cookie } });
  if (!file.ok) throw new Error(`층 정보 받기 실패 (HTTP ${file.status})`);
  return JSON.parse(await file.text());
}

function keysOf(o) {
  const out = [];
  for (const [g, kv] of Object.entries(o.properties || {}))
    if (kv && typeof kv === "object") for (const [k, v] of Object.entries(kv)) out.push({ g, k, v });
  return out;
}
function valueOf(o, names) {
  const hit = keysOf(o).find((x) => names.includes(x.k));
  return hit == null ? "" : String(Array.isArray(hit.v) ? hit.v[0] : hit.v);
}
