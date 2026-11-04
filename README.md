# BIM 현장사진 연동

> 현장에서 로그인한 상태로 QR을 찍고 사진을 올리면, 그 사진이 Revit 모델의 해당 공간에 연결되고, Revit이나 사이트의 3D 모델에서 그 공간을 누르면 사진이 뜨는 시스템

시스템설계 과목 팀 프로젝트 · 현장 사진 보드판 앱(동산보드판)의 업그레이드. 다른 회사도 가입해 자기 현장에 쓰는 **서비스처럼** 만듭니다 (결정 D-25, 결제는 만들지 않음)

---

## 어떻게 동작하나

0. 회사 담당자가 **가입 → 현장 만들기 → 모델 올리기**를 하면 3D 보기와 공간 · QR이 준비되고, 조원은 **초대 링크**로 들어온다
1. 현장 작성자가 폰으로 **웹에 로그인**한다 — 누구인지, 어느 현장인지 정해진다
2. 그 화면 안에서 공간 입구의 **QR을 찍는다** — "103동 3F 308호 욕실1"이 뜬다
3. 사진을 찍고 **분류(시공 · 안전 · 품질) · 공종 · 메모**만 고른다. 위치 · 작성자 · 공사명 · 시간은 자동
4. 보드판이 합성된 사진이 서버에 저장된다
5. 사무실에서 **Revit 모델의 그 공간을 클릭**하면 오른쪽 패널에 사진이 뜬다. 범위(공간 · 호 · 층 · 동 · 현장)와 분류로 걸러 본다
6. Revit이 없어도 **사이트의 3D 보기**에서 원하는 층만 골라 공간을 누르면 같은 사진이 뜬다

```
[현장]   로그인 → QR → 촬영 → 분류·공종·메모 → 올리기
                              │
                              ▼
                        [Supabase]  현장 › 동 › 층 › 호 › 공간 + 사진
                              │
                ┌─────────────┴─────────────┐
                ▼                           ▼
[사무실] Revit에서 클릭              [브라우저] 3D 보기 → 층 고르기 → 클릭
                └──────────┬────────────────┘
                           ▼
                사진 화면 (웹 하나, 두 곳이 같이 씀) → 범위·분류별 사진
```

Revit 모델(.rvt)은 수정하지 않습니다. 애드인은 모델에서 프로젝트 번호 · 동 · Room 번호를 읽어 사진 화면을 띄우기만 합니다. 3D 보기는 같은 모델을 Autodesk 뷰어로 보여줍니다 (결정 D-23, D-24). 사진은 올리기와 보기 모두 **그 현장 구성원만** 합니다 (결정 D-26).

---

## 문서

| 문서 | 내용 |
|---|---|
| [시스템 개요](docs/overview.md) | 한 장 요약 — 처음 오면 여기부터 |
| [요구사항](docs/requirements.md) | 무엇을 해야 하는지, 요구사항 번호 |
| [데이터 형식](docs/data-model.md) | 테이블 · 저장 경로 · QR · 권한. **웹 · 애드인 · 서버의 기준** |
| [결정 기록](docs/decisions.md) | 왜 이렇게 정했는지 (D-01 ~) |
| [진행 상황](docs/roadmap.md) | 단계별 할 일과 담당 |
| [Revit 작업 안내](docs/revit-model-guide.md) | 애드인 확인, 시연 모델 준비 (Revit에서 직접) |

---

## 폴더 구조

| 폴더 | 내용 | 상태 |
|---|---|---|
| `docs/` | 설계 문서 | 설계 v2 작성됨 |
| `supabase/` | 서버 설정 SQL, 시드, 연결 테스트 | v2 · 서비스 기능(003) 적용됨 · 연결 테스트 38/38 |
| `web/` | 소개 · 가입 · 현장 웹 · 관리자 웹(현장 만들기 · 초대 · 모델 올리기) · 사진 화면 · 3D 보기 (Next.js) | 9 ~ 12 · 14단계 |
| `revit-addin/` | Revit 애드인 (C#) | 방 클릭 → 현장 › 동 › 층 › 호 표시 · 패널에 사진 화면, 모델 준비, 공간 목록 내보내기. 13단계에서 실제 사진 화면 연결 |
| `tools/` | Dynamo 스크립트 | 선택사항 |

---

## 기술 스택

| 영역 | 기술 |
|---|---|
| 현장 웹 · 관리자 웹 · 사진 화면 | Next.js · TypeScript · Tailwind CSS |
| 웹 3D 보기 | Autodesk Platform Services(APS) Viewer |
| 서버 · DB · 로그인 · 사진 저장 | Supabase (PostgreSQL + Auth + Storage) |
| Revit 애드인 | C# · .NET 8 · WPF · Revit 2026 API |
| BIM 모델 | Revit 2026 공식 샘플 *Snowdon Towers Sample Architectural*을 세분화한 복사본 |

---

## 시작하기

### 공통

1. 이 저장소 내려받기: `git clone <저장소 주소>`
2. 문서 읽기: 개요 → 요구사항 → 데이터 형식 → 결정 기록
3. [진행 상황](docs/roadmap.md)에서 맡을 작업의 담당 칸에 이름 적기

### 역할별

**웹 담당** — 9 ~ 12 · 14단계 (7-2단계 서버 서비스 기능이 끝난 뒤)
- Node.js 20 이상
- Supabase 프로젝트 초대 받기 (저장소 관리자에게 요청)
- [web/README.md](web/README.md)

**Revit 애드인 담당** — 8 · 13단계
- Revit 2026
- Visual Studio 2022 + `.NET 데스크톱 개발` 워크로드
- .NET SDK 8 이상 — 터미널에서 `dotnet --list-sdks` 입력 시 `8.x` 또는 `9.x`가 보이면 됨. 애드인은 SDK 버전과 상관없이 `net8.0-windows`로 빌드합니다
- [revit-addin/README.md](revit-addin/README.md)

**발표 · 사업성 · QR · 테스트 담당** — 언제든 (15단계 사업성 자료 포함)
- [진행 상황](docs/roadmap.md)의 "언제든 맡을 수 있는 일"

### BIM 모델

모델 파일은 저장소에 올리지 않습니다.

- **원본**: Revit 2026을 설치하면 누구에게나 아래 경로에 있습니다
  ```
  C:\Program Files\Autodesk\Revit 2026\Samples\Snowdon Towers Sample Architectural.rvt
  ```
- **시연용 세분화 복사본**: 6단계에서 만들고, 필요한 조원에게 따로 전달합니다 (결정 D-21)

### 배포

- `main`에 올라간 커밋은 Vercel이 https://bim-photo.vercel.app 으로 **자동 배포**합니다 (2 ~ 3분). 다른 브랜치는 미리보기 배포만 만듭니다
- 이 저장소는 개인 계정(min52185)의 비공개 저장소입니다. Vercel 무료 등급은 GitHub **조직** 저장소의 구성원 커밋만 막고, 개인 계정 저장소에 초대받은 구성원(Collaborator)의 커밋은 배포합니다 ([Vercel 문서](https://vercel.com/docs/deployments/git#deploying-private-git-repositories))
- **커밋 이메일은 자기 GitHub 계정에 인증된 이메일**이어야 합니다. 다르면 Vercel이 작성자를 알아보지 못해 배포가 막힐 수 있습니다. `git config user.email`로 보고, GitHub → Settings → Emails의 주소나 noreply 주소(`…@users.noreply.github.com`)로 맞춥니다
- `main`에 올리면 바로 실제 사이트에 나갑니다. 웹을 바꿨으면 `web`에서 `npm run build`가 통과하는지 보고 올립니다
- 배포가 실패하거나 막히면 GitHub 커밋 옆에 ✗가 뜹니다. Vercel 기록은 저장소 관리자만 볼 수 있으니 알려 주세요

---

## 규칙

- **비밀키는 커밋하지 않습니다.** Supabase 키는 각자 `.env.local`에 두고, 저장소에는 빈 양식(`.env.example`)만 올립니다. Autodesk 비밀키는 사이트 서버 쪽 환경 변수에만 둡니다
- **공유가 제한된 도면은 Autodesk(3D 보기)에 올리지 않습니다.** 올린 파일은 Autodesk 클라우드에 저장됩니다
- **`.rvt` 파일은 커밋하지 않습니다.** 용량이 크고 바이너리라 Git으로 관리하기 어렵습니다
- **데이터 형식을 바꿀 땐 문서부터 고칩니다.** `docs/data-model.md`를 먼저 수정하고 웹 · 애드인 · 서버를 맞춥니다
- 작업은 브랜치에서 하고 `main`에 합칩니다. 예: `web/upload-page`, `addin/dock-panel`
- 새로 내린 결정은 [결정 기록](docs/decisions.md)에 추가합니다

---

## 크레딧

`tools/dynamo/`의 변환 스크립트는 MAGNO 팀의 JSON 도면 형식을 사용합니다. — *powered by MAGNO*
