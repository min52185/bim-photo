# BIM 현장사진 연동

> 현장에서 찍은 사진이 Revit 모델의 해당 호실에 연결되고, Revit에서 호실을 누르면 그 사진이 뜨는 시스템

시스템설계 과목 팀 프로젝트 · 현장 사진 보드판 앱(동산보드판)의 업그레이드

---

## 어떻게 동작하나

1. 현장 관리자가 방 입구의 **QR 코드**를 폰 카메라로 비춘다
2. 그 방의 **업로드 웹페이지**가 열린다 (앱 설치 없음)
3. 사진을 찍으면 보드판 정보가 합성되고, **방 번호와 함께 서버에 저장**된다
4. 사무실에서 **Revit 모델의 그 방을 클릭**하면 우측 패널에 사진이 뜬다

```
[현장]   QR 스캔 → 웹에서 촬영·업로드
                       │
                       ▼
                 [Supabase]  사진 + 방 번호
                       │
                       ▼
[사무실] Revit에서 방 클릭 → 애드인이 조회 → 패널에 사진
```

Revit 모델(.rvt)은 수정하지 않습니다. 애드인은 방 번호(`Room.Number`)를 읽어 서버에서 사진을 가져오기만 합니다.

---

## 폴더 구조

| 폴더 | 내용 | 상태 |
|---|---|---|
| `docs/` | 설계 문서, 결정 기록, 진행 상황 | 작성됨 |
| `supabase/` | 테이블·사진 저장소 설정 SQL | 4단계 |
| `web/` | 사진 업로드 웹 (Next.js) | 6단계 |
| `revit-addin/` | Revit 애드인 (C#) | 5·7단계 |
| `tools/` | Dynamo 스크립트, QR 생성기 | 일부 작성됨 |

진행 상황은 [docs/roadmap.md](docs/roadmap.md)에서 확인하세요.

---

## 기술 스택

| 영역 | 기술 |
|---|---|
| 업로드 웹 | Next.js · TypeScript · Tailwind CSS |
| 서버 · DB · 사진 저장 | Supabase (PostgreSQL + Storage) |
| Revit 애드인 | C# · .NET 8 · WPF · Revit 2026 API |
| BIM 모델 | Revit 2026 공식 샘플 *Snowdon Towers Sample Architectural* |

---

## 시작하기

### 공통

1. 이 저장소 내려받기: `git clone <저장소 주소>`
2. 문서 읽기: [시스템 개요](docs/overview.md) → [결정 기록](docs/decisions.md) → [진행 상황](docs/roadmap.md)
3. [진행 상황](docs/roadmap.md)에서 맡을 작업의 담당 칸에 이름 적기

### 역할별

**웹 담당** — 6단계부터
- Node.js 20 이상
- Supabase 프로젝트 초대 받기 (저장소 관리자에게 요청)
- [web/README.md](web/README.md)

**Revit 애드인 담당** — 5단계부터
- Revit 2026
- Visual Studio 2022 + `.NET 데스크톱 개발` 워크로드
- .NET 8 SDK — 터미널에서 `dotnet --list-sdks` 입력 시 `8.x`가 보여야 함
- [revit-addin/README.md](revit-addin/README.md)

**발표 · QR · 테스트 담당** — 언제든
- [진행 상황](docs/roadmap.md)의 "언제든 맡을 수 있는 일"

### BIM 모델

모델 파일은 저장소에 올리지 않습니다. Revit 2026을 설치하면 누구에게나 같은 파일이 아래 경로에 있습니다.

```
C:\Program Files\Autodesk\Revit 2026\Samples\Snowdon Towers Sample Architectural.rvt
```

---

## 규칙

- **비밀키는 커밋하지 않습니다.** Supabase 키는 각자 `.env.local`에 두고, 저장소에는 빈 양식(`.env.example`)만 올립니다
- **`.rvt` 파일은 커밋하지 않습니다.** 용량이 크고 바이너리라 Git으로 관리하기 어렵습니다
- **데이터 형식을 바꿀 땐 문서부터 고칩니다.** `docs/data-model.md`(3단계에서 작성)를 먼저 수정하고 웹·애드인을 맞춥니다. 웹과 애드인이 같은 형식을 쓰기 때문입니다
- 작업은 브랜치에서 하고 `main`에 합칩니다. 예: `web/upload-page`, `addin/dock-panel`
- 새로 내린 결정은 [결정 기록](docs/decisions.md)에 추가합니다

---

## 크레딧

`tools/dynamo/`의 변환 스크립트는 MAGNO 팀의 JSON 도면 형식을 사용합니다. — *powered by MAGNO*
