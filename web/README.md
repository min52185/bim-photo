# web — 소개 · 가입 · 현장 웹 · 관리자 웹 · 사진 화면 · 3D 보기

Next.js로 만드는 웹입니다. 9단계(현장 웹), 10단계(관리자 웹), 11단계(사진 화면), 12단계(3D 보기 · 모델 올리기), 14단계(소개 · 가입 · 요금제)에서 만듭니다. 기준 문서는 [데이터 형식](../docs/data-model.md)과 [요구사항](../docs/requirements.md)입니다.

**모든 화면은 로그인한 그 현장 구성원만** 씁니다. 로그인 없이 보이는 것은 소개 · 가입 · 로그인 · 요금제 페이지뿐입니다 (결정 D-26).

## 소개 · 가입 · 요금제 (C-01 ~ C-04)

- 소개 페이지와 [무료로 시작하기], 로그인한 사람은 내 현장으로
- 가입: 이메일 · 비밀번호 · 이름, 이메일 확인 없이 바로 로그인 (결정 D-27)
- 새 현장 만들기: 공사명 · 현장 코드(= Revit 프로젝트 번호) → 서버 함수 `create_site` ([데이터 형식 14장](../docs/data-model.md#14-가입--현장-만들기--초대-결정-d-25-d-27))
- 요금제: 무료 · 프로 · 기업 표. 유료는 "준비 중", 결제 없음 (결정 D-25)

## 현장 웹 (W-01 ~ W-16)

1. 이메일 · 비밀번호 로그인, 로그아웃할 때까지 유지
2. 소속 현장 자동 결정 (여럿이면 선택)
3. **화면 안에서 QR 찍기** → 위치 "103동 3F 308호 욕실1" 표시. 다른 현장 · 없는 · 떼어낸 QR은 거부
4. QR 주소(`/q/{code}`)로 들어온 경우 로그인 후 같은 위치로
5. 위치 유지, 30분 후 만료
6. 촬영 → **분류**(시공 · 안전 · 품질 · 설비 · 감리, 여러 개, 최소 1개. 감리 회원은 감리로 고정 — D-35) → **공종**(목록 + 직접 입력, 필수) → **메모**(선택)
7. 보드판 합성 미리보기 (표시용 · 썸네일에만)
8. 올리기 직전 위치 확인 → 3종 업로드 → 실패하면 다시 시도
9. 홈 화면에 추가해 앱처럼 쓰기

## 관리자 웹 (A-01 ~ A-03, V-07)

- **구성원 초대** — 이메일 · 역할 → 초대 링크(`/invite/{token}`) 복사. 메일은 보내지 않음 (결정 D-27)
- **모델 올리기** — .rvt를 브라우저가 Autodesk 저장소에 직접 올림 → 변환 진행률 → 3D 보기 연결 ([데이터 형식 15장](../docs/data-model.md#15-모델-올리기--공간-자동-등록-결정-d-28))
- **공간 등록** — 변환된 모델을 뷰어로 열어 Room을 읽고 미리보기 → [등록]. 애드인에서 내보낸 공간 목록 파일도 같은 미리보기로 (결정 D-28)
- **QR 출력** — 공간별 QR과 이름표 인쇄

## 사진 화면 (P-01 ~ P-07)

- 주소 `/photos/{현장 코드}?b={동}&r={Room 번호}` 로 열면 그 공간의 사진 ([데이터 형식 12장](../docs/data-model.md#12-사진-화면-주소))
- 경로 · 범위 · 걸러 보기 · 분류 탭 · 사진 목록 · 크게 보기
- **3D 보기의 옆 패널과 Revit 애드인 패널이 같은 화면을 띄웁니다** (결정 D-24). `embed=1`이면 좁은 패널 모양

## 3D 보기 (V-01 ~ V-06)

- 주소 `/view/{현장 코드}` — 현장에 등록된 모델을 Autodesk 뷰어로 ([데이터 형식 13장](../docs/data-model.md#13-웹-3d-보기가-하는-일-결정-d-23))
- 층 고르기, 방을 누르면 옆 패널에 사진 화면, 사진 있는 공간 색칠
- Autodesk 비밀키는 서버 쪽(`/api/aps/token`, `/api/models/…`)에만. 브라우저에는 보기 전용 토큰과 올리기용 서명 주소만 줍니다

## 필요한 것

- Node.js 20.9 이상 (Next.js 16)
- 저장소 맨 위 `.env.local`의 `SUPABASE_URL` · `SUPABASE_ANON_KEY` — 연결 테스트 · `tools/aps`와 같은 파일을 씁니다. `web/` 안에 따로 만들지 않습니다
- (배포 뒤) `SITE_URL` — 초대 링크와 QR에 들어갈 사이트 주소 (예: `https://bim-photo.vercel.app`). 없으면 지금 접속한 주소를 씁니다. localhost로 만든 QR은 폰에서 열리지 않으니, 붙일 QR은 배포 뒤에 출력합니다
- 카메라 · QR 인식은 **HTTPS에서만** 동작합니다. 배포는 Vercel 등 HTTPS가 기본인 곳에
- QR 인식은 안드로이드 크롬과 아이폰 사파리의 지원이 달라 **QR 인식 라이브러리**를 씁니다 (결정 D-16)

## 실행하기

```
cd web
npm install
npm run dev
```

브라우저에서 http://localhost:3100 을 엽니다. 3100번을 쓰는 것은 다른 프로젝트(3000)와 3D 시험 서버(3101)와 겹치지 않게 하려는 것입니다.

| 명령 | 하는 일 |
|---|---|
| `npm run dev` | 개발 서버 (고치면 바로 반영) |
| `npm run build` | 배포용 빌드. Suspense 빠짐 등 오류를 여기서 잡음 |
| `npm run lint` | 코드 검사 |

## 배포 (Vercel)

**https://bim-photo.vercel.app** — GitHub `main`에 올리면 Vercel이 자동으로 다시 배포합니다.

| 설정 | 값 |
|---|---|
| Root Directory | `web` |
| 환경 변수 | `SUPABASE_URL` · `SUPABASE_ANON_KEY` · `APS_CLIENT_ID` · `APS_CLIENT_SECRET` (값은 `.env.local`과 같음). `SITE_URL`은 비워도 접속한 주소를 씀 |
| 넣지 않는 것 | Supabase 비밀키(service_role) — Vercel의 Supabase 연동(Add)도 쓰지 않음 |

환경 변수를 바꾸면 **Deployments → ⋯ → Redeploy**로 다시 배포해야 반영됩니다.

## 구조

| 경로 | 하는 일 |
|---|---|
| `next.config.ts` | 저장소 맨 위 `.env.local`을 읽고, 브라우저에는 Supabase 주소 · 공개 키 두 개만 넘김 |
| `src/proxy.ts` | 모든 요청 앞에서 로그인 쿠키를 갱신하고, 로그인 안 한 사람을 로그인 화면으로 보냄 (Next.js 16에서 미들웨어의 새 이름) |
| `src/lib/supabase/client.ts` · `server.ts` | 브라우저용 · 서버용 Supabase 연결. 서버도 **요청한 사람의 로그인**으로 부름 (RLS 그대로) |
| `src/lib/auth.ts` | 로그인한 사람 읽기 (`getCurrentUser`, `requireUser`) |
| `src/lib/next-path.ts` | 로그인 뒤 돌아갈 주소(`?next=`) — 우리 사이트 안 주소만 받음 |
| `src/lib/sites.ts` | 내가 그 현장의 구성원인지 · 역할, 사람이 읽는 공간 이름 |
| `src/lib/space-list.ts` | 공간 목록 파일 읽기 · 거르기 (데이터 형식 11장). **애드인 `SpaceExport.cs`와 같은 규칙** — 12단계 자동 등록도 이것을 씀 |
| `src/lib/site-origin.ts` | 초대 링크 · QR에 넣을 사이트 주소 (`SITE_URL`, 없으면 지금 주소) |
| `src/components/admin-shell.tsx` | 관리자 화면 틀 — 관리자가 아니면 안내만 |
| `src/lib/categories.ts` · `roles.ts` | 분류 탭 규칙 (데이터 형식 5장, D-33), 역할별로 보이는 분류 (D-35) |
| `src/app/photos/[site]/find-bar.tsx` | 찾기 줄 — 동 · 층 · 호 · 공간 · 기간 (P-12, D-37) |
| `src/app/photos/[site]/photo-actions.tsx` | 사진 고치기 · 취소 · 조치 완료 · 이력 · 긴급 확인 (D-36, D-38) |
| `src/app/api/photos/[id]/urgent/route.ts` · `public/sw.js` · `src/components/push-toggle.tsx` | 긴급 알림 보내기 · 받기 · 켜기 (데이터 형식 18장) |
| `src/lib/field-location.ts` | 현장 웹의 현재 위치(폰에 저장, 30분) · QR 내용 해석 · QR로 위치 찾기 · 최근 공종 |
| `src/lib/board.ts` | 보드판 합성 · 표시용(1920) · 썸네일(400) 만들기. 원본에는 그리지 않음 (D-09) |
| `src/app/(site)/field/` | 사진 올리기 화면(`field-app.tsx`) · 화면 안 QR 찍기(`qr-scanner.tsx`, `@zxing/browser`) |
| `src/lib/aps.ts` | Autodesk 호출 (서버 전용, `APS_CLIENT_SECRET`은 여기서만) — 보기 전용 토큰, 올리기 서명 주소 · 완료, 변환 요청 · 상태 |
| `src/lib/aps-viewer.ts` | 브라우저의 Autodesk 뷰어 — 3D 보기와 공간 자동 등록이 같이 씀. 모델의 Room을 공간 목록 모양으로 읽기 (층 이름 · 면적 ㎡ · 고유 ID) |
| `src/lib/models.ts` | 3D 모델 기록 모양 · 올리기 전 검사(.rvt, 공유X, 2GB) · 하루 한도 안내 |
| `src/app/(site)/admin/[site]/model/` | 3D 모델 올리기 화면 — 조각마다 서명 주소로 직접 PUT(진행률) → 변환 → 10초마다 상태 |
| `src/lib/badge-groups.ts` | 3D 보기의 가까운 숫자 묶기 (D-42) |
| `src/lib/view-filter.ts` | 3D 보기의 볼 사진 고르기 · 색칠 셈법 (사진 화면의 탭과 같음, D-33) · 옆 패널 주소 |
| `src/app/(site)/view/[site]/model-viewer.tsx` | 3D 보기 화면 — Autodesk 뷰어(CDN `viewers/7.*`)를 불러와 층 · 방 · 색칠 · 옆 패널을 붙임 |
| `src/lib/photos.ts` | 사진 화면 데이터 — 현장 · 동 · 공간 찾기, 범위별 `photo_list` 읽기 |
| `src/lib/photo-zip.ts` | 여러 장 받기 — 브라우저에서 원본을 받아 zip 하나로 (P-09) |
| `src/app/(site)/building-demo.tsx` · `building-scene.ts` | 소개 화면의 3D 건물 (D-32). 장면은 Three.js로 코드에서 짓고, 소개 화면에서만 불러온다 |
| `src/app/(site)/demo-site.ts` · `plan-demo.tsx` | 예시 건물의 공간 · 보드판 내용, 대체 화면인 평면도 |
| `src/app/(site)/` | 위쪽 줄이 있는 일반 화면 묶음. 괄호 폴더라 주소에는 안 나타남 |
| `src/app/photos/[site]/` | 사진 화면. Revit 패널에 들어가야 해서 `(site)` 밖에 두고, `embed=1`이 아닐 때만 위쪽 줄을 그림 |
| `src/components/` | 위쪽 줄, 로그인 · 가입 상자, 아직 만들지 않은 화면 자리(`Planned`) |

### 주소

| 주소 | 화면 | 로그인 | 상태 |
|---|---|---|---|
| `/` | 소개 (C-01). 로그인했으면 `/sites`로 | | 초안 (14단계에서 다듬음) |
| `/login` · `/signup` | 로그인 (W-01) · 가입 (C-02). `?next=`로 돌아갈 곳 | | **동작** |
| `/pricing` | 요금제 (C-04) | | 자리만 (14단계) |
| `/sites` | 내 현장 — 소속 현장 · 역할, 화면 바로가기 | 필요 | **동작** |
| `/sites/new` | 새 현장 만들기 (C-03) | 필요 | **동작** (10단계) |
| `/field` | 현장 웹 — 현장 결정 · QR 찍기 · 위치 30분 · 촬영 · 분류 · 공종 · 메모 · 보드판 · 확인 · 3종 업로드 · 연속 촬영 (W-02 ~ W-15) | 필요 | **동작** (9단계) |
| `/q/{code}` | QR 주소 — 폰 기본 카메라로 찍으면 로그인 뒤 같은 위치로 (W-05) | 필요 | **동작** (9단계) |
| `/manifest.webmanifest` · `/icon` · `/apple-icon` | 홈 화면에 추가 (W-16). 아이콘을 열면 `/field` | | **동작** (9단계) |
| `/admin/{현장}` | 관리자 웹 — 구성원 · 초대 링크 (A-03) | 필요 · 관리자 | **동작** (10단계) |
| `/admin/{현장}/model` | 3D 모델 올리기 — .rvt 고르기 · 기본 동 → 올리기 · 변환 진행률 → 3D 보기에 연결 (V-05, V-07) | 필요 · 관리자 | **동작** (12단계) |
| `/admin/{현장}/spaces` | 공간 등록 — 3D 모델에서 Room 읽기(자동, `?auto=1`이면 바로) 또는 공간 목록 파일 → 미리보기 → 등록 (A-01) | 필요 · 관리자 | **동작** (10 · 12단계) |
| `/admin/{현장}/qr` | QR 출력 — 동 · 층 · 호로 골라 인쇄 (A-02) | 필요 · 관리자 | **동작** (10단계) |
| `/invite/{token}` | 초대 받기 (A-03). 로그인 전에도 내용을 보여줌 | | **동작** (10단계) |
| `/photos/{현장}` | 사진 화면 (P-01 ~ P-07) — Revit 패널 · 3D 옆 패널 | 필요 | **동작** (11단계) |
| `/view/{현장}` | 웹 3D 보기 — 층 고르기 · 방 누르기 · 옆 패널 사진 화면 · 볼 사진 고르기 · 색칠 (V-01 ~ V-04, V-09) | 필요 | **동작** (12단계) |
| `/api/aps/token` | 3D 보기용 Autodesk 보기 전용 토큰 (V-06). 비밀키는 서버에만 | 필요 | **동작** (12단계) |
| `POST /api/models` · `POST /api/models/{id}/complete` · `GET /api/models/{id}` | 모델 올리기 시작(기록 + 서명 주소) · 완료(변환 요청) · 상태(변환이 끝나면 3D 모델로) — [데이터 형식 15장](../docs/data-model.md#15-모델-올리기--공간-자동-등록-결정-d-28) | 필요 · 관리자 | **동작** (12단계) |

### Next.js 16에서 주의할 것

- `create-next-app` 기본값대로 **Cache Components**가 켜져 있습니다. 로그인 정보(쿠키)를 읽는 컴포넌트는 반드시 `<Suspense>` 안에 둡니다. 밖에 두면 `npm run build`가 실패합니다. `src/app/sites/page.tsx`가 예시입니다
- 서버에서 Supabase를 부를 때는 **`src/lib/supabase/server.ts`의 `createClient()`만** 씁니다. 안에 `await connection()`이 있어서, Supabase가 로그인 만료를 현재 시각으로 확인할 때 나는 "unstable value `Date.now()`" 오류를 막습니다 (2026-10-29에 실제로 났던 오류)
- 인터넷의 예제는 대부분 `middleware.ts`를 쓰지만, 16부터는 `proxy.ts`입니다
- `web/AGENTS.md`는 `next dev`가 만드는 파일입니다. 지우지 말고 같이 커밋합니다. 설치된 문서(`node_modules/next/dist/docs/`)를 먼저 보라는 안내입니다
- 쿼리 결과 타입은 `.returns<T>()` 대신 `.overrideTypes<T, { merge: false }>()`를 씁니다 (supabase-js 2.118에서 `returns`는 사용 중단)

## 지켜야 할 것

- 브라우저 코드에는 공개 키만 씁니다. `APS_CLIENT_SECRET`은 서버 코드(라우트 핸들러)에서만 읽습니다
- 서버 코드도 Supabase 비밀키(service_role)를 쓰지 않고, 요청한 사람의 로그인으로 Supabase를 부릅니다
- 모델 파일은 서버를 거치지 않습니다. Vercel 함수는 요청 본문이 4.5MB까지입니다 (결정 D-28)
- 결제 · 약관은 만들지 않습니다 (결정 D-25)
- 분류 버튼 순서는 항상 시공 → 안전 → 품질 → 설비 → 감리
- 원본 사진에는 보드판을 합성하지 않습니다 (결정 D-09)

## 현재 상태

**기본 틀** (2026-10-29) — Next.js 16.4.3 · React 19 · Tailwind CSS 4 · `@supabase/ssr` 0.12.7.
- 로그인 · 가입 · 로그아웃 · 내 현장이 동작합니다
- 나머지 주소는 몇 단계에서 무엇을 만드는지 보여주는 자리입니다

확인한 것:
- 빌드 · 코드 검사 · 타입 검사 통과
- 브라우저 파일에는 Supabase 주소 · 공개 키(anon)만 들어 있습니다. Autodesk 비밀키 · 테스트 비밀번호는 없습니다
- 테스트 계정으로 로그인 흐름 7개 확인
  - 로그인 안 하면 로그인 화면으로 가고, 돌아갈 주소를 지킵니다
  - 밖으로 나가는 `next`는 막습니다
  - kmn은 SNOWDON · TEST 관리자로, smkang은 OTHER 작성자로만 보입니다

사이트 주소(Vercel)는 아직 정하지 않았습니다.
