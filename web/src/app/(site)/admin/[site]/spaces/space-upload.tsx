"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type ChangeEvent } from "react";
import { buttonClass } from "@/components/auth-card";
import { createClient } from "@/lib/supabase/client";
import { parseSpaceFile, prepareSpaces, type PreparedSpaces } from "@/lib/space-list";

type Result = { buildings_added: number; spaces_added: number; spaces_updated: number; tags_added: number };

/** 공간 목록 파일 → 미리보기 → [등록] → register_spaces (관리자 로그인, 데이터 형식 8 · 11장) */
export function SpaceUpload({ siteId, siteCode }: { siteId: string; siteCode: string }) {
  const router = useRouter();
  const [fileName, setFileName] = useState("");
  const [model, setModel] = useState("");
  const [prepared, setPrepared] = useState<PreparedSpaces | null>(null);
  const [error, setError] = useState("");
  const [result, setResult] = useState<Result | null>(null);
  const [pending, setPending] = useState(false);

  async function onFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    setPrepared(null);
    setResult(null);
    setError("");
    if (!file) return;
    setFileName(file.name);
    const parsed = parseSpaceFile(await file.text(), siteCode);
    if ("error" in parsed) {
      setError(parsed.error);
      return;
    }
    setModel(parsed.model);
    setPrepared(prepareSpaces(parsed.spaces));
  }

  async function register() {
    if (!prepared) return;
    setPending(true);
    setError("");
    const { data, error } = await createClient().rpc("register_spaces", { p_site_id: siteId, p_spaces: prepared.rows });
    setPending(false);
    if (error) {
      setError(error.message);
      return;
    }
    setResult((Array.isArray(data) ? data[0] : data) as Result);
    setPrepared(null);
    router.refresh();
  }

  const skipped = prepared ? prepared.noBuilding.length + prepared.noNumberOrName.length + prepared.duplicates.length : 0;

  return (
    <div className="flex flex-col gap-4">
      <label className="flex flex-col gap-2 rounded-xl border border-dashed border-slate-300 p-5">
        <span className="font-semibold">공간 목록 파일 올리기</span>
        <span className="text-sm text-slate-600">
          Revit 리본 <b>BIM 사진 → 모델 관리 → 공간 목록 내보내기</b>로 만든 <code>.json</code> 파일 (예:{" "}
          <code>{siteCode}-spaces-날짜.json</code>)
        </span>
        <input type="file" accept=".json,application/json" onChange={onFile} className="text-sm" />
      </label>

      {error && <p className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</p>}

      {prepared && (
        <div className="flex flex-col gap-3 rounded-xl border border-slate-200 p-5">
          <h2 className="font-semibold">미리보기 — {fileName}</h2>
          {model && <p className="text-xs text-slate-500">모델: {model}</p>}
          <ul className="text-sm">
            {prepared.byBuilding.map((b) => (
              <li key={b.code}>
                <b>{b.code}동</b> — 공간 {b.count}개 (호가 있는 공간 {b.withUnit}개)
              </li>
            ))}
          </ul>
          {prepared.noType > 0 && (
            <p className="text-sm text-slate-600">
              공간종류가 빈 공간 {prepared.noType}개는 모델 준비를 하지 않은 Room입니다. 그대로 등록해도 됩니다.
            </p>
          )}
          {skipped > 0 && (
            <details className="text-sm">
              <summary className="cursor-pointer text-amber-700">서버가 받지 않는 Room {skipped}개를 뺐습니다 (자세히)</summary>
              <Skipped title="동 정보 없음" items={prepared.noBuilding} />
              <Skipped title="같은 동에 Room 번호가 겹침" items={prepared.duplicates} />
              <Skipped title="번호나 이름이 비어 있음" items={prepared.noNumberOrName} />
            </details>
          )}
          <p className="text-sm text-slate-600">
            이미 있는 공간(같은 동 · 번호)은 이름 · 층 · 호 · 공간종류만 고칩니다. 새 공간마다 QR 표식이 하나씩 생깁니다.
          </p>
          <button type="button" onClick={register} disabled={pending || prepared.rows.length === 0} className={buttonClass}>
            {pending ? "등록하는 중…" : `공간 ${prepared.rows.length}개 등록`}
          </button>
        </div>
      )}

      {result && (
        <div className="flex flex-col gap-2 rounded-xl border border-emerald-300 bg-emerald-50 p-5 text-sm text-emerald-900">
          <p className="font-semibold">등록했습니다</p>
          <p>
            동 +{result.buildings_added} · 공간 +{result.spaces_added} (고침 {result.spaces_updated}) · QR 표식 +{result.tags_added}
          </p>
          <Link href={`/admin/${encodeURIComponent(siteCode)}/qr`} className="font-semibold underline">
            QR 출력하러 가기
          </Link>
        </div>
      )}
    </div>
  );
}

function Skipped({ title, items }: { title: string; items: string[] }) {
  if (items.length === 0) return null;
  return (
    <div className="mt-2">
      <p className="font-semibold">
        {title} ({items.length}개)
      </p>
      <ul className="list-inside list-disc text-slate-600">
        {items.slice(0, 20).map((i) => (
          <li key={i}>{i}</li>
        ))}
        {items.length > 20 && <li>외 {items.length - 20}개</li>}
      </ul>
    </div>
  );
}
