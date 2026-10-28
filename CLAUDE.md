# CLAUDE.md

이 저장소에서 작업하는 AI 도구(Claude Code 등)를 위한 안내입니다. 사람이 읽어도 됩니다.

## 프로젝트

현장 사진을 QR로 방에 연결해 업로드하고, Revit 2026 애드인에서 방을 클릭하면 그 사진을 보여주는 시스템. 시스템설계 과목 팀 프로젝트.

- 개요: `docs/overview.md`
- 결정과 이유: `docs/decisions.md`
- 진행 상황: `docs/roadmap.md`
- 데이터 형식: `docs/data-model.md` (3단계에서 작성)

## 구조

- `web/` — Next.js 업로드 웹. 모바일 우선
- `revit-addin/` — C# / .NET 8 / Revit 2026 API 애드인
- `supabase/` — DB·Storage 설정 SQL, 방 목록 seed
- `tools/` — Dynamo 스크립트, QR 생성기
- `docs/` — 설계 문서

## 반드시 지킬 것

- **데이터 형식의 기준은 `docs/data-model.md`** 입니다. 테이블·필드·저장 경로·QR 주소 형식을 바꿀 땐 이 문서를 먼저 고치고 웹과 애드인을 맞춥니다
- **애드인은 Revit 모델을 수정하지 않습니다.** 읽기 전용입니다. 트랜잭션을 여는 코드를 추가하지 않습니다 (결정 D-05)
- **방을 식별하는 키는 `Room.Number`** 입니다
- 비밀키(`.env*`, Supabase service_role 키)와 `.rvt` 파일은 커밋하지 않습니다
- 웹 브라우저 쪽 코드에는 Supabase **anon 키만** 씁니다
- Revit 2024 이전(.NET Framework 4.8) 기준 예제를 그대로 쓰지 않습니다. 이 프로젝트는 Revit 2026 / .NET 8입니다
- 선택 감지는 `Idling` 이벤트가 아니라 `SelectionChanged`(Revit 2023+)를 씁니다

## 작성 규칙

- 문서와 화면 문구는 한국어, 코드 식별자와 파일 이름은 영어
- 새 결정은 `docs/decisions.md`에 번호를 붙여 추가
- 작업을 마치면 `docs/roadmap.md` 체크박스 갱신
