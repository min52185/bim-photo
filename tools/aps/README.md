# aps — 3D 보기 미리 확인

웹 3D 보기(결정 D-23)를 만들기 전에, **Autodesk 뷰어로 우리 모델의 층 고르기와 공간 클릭이 되는지** 먼저 확인하는 도구입니다. [진행 상황](../../docs/roadmap.md)의 "3D 보기 미리 확인"에 해당합니다. 실제 3D 보기와 모델 올리기는 12단계에 `web/`에서 만듭니다. 그 뒤에도 이 스크립트는 개발 · 예비용으로 남깁니다 (결정 D-28).

| 파일 | 하는 일 |
|---|---|
| `upload-model.mjs` | .rvt를 Autodesk 저장소에 올리고 3D로 변환 (Room이 들어가도록 master view 켬). `--register`이면 서버 `models`에도 등록해 웹 3D 보기에 연결 (V-05) |
| `supabase.mjs` | `--register`가 쓰는 서버 호출 — 현장 관리자 본인 로그인으로 `models` 추가 · 상태 갱신 (비밀키 없음) |
| `check-model.mjs` | 변환 결과에 **층 정보**와 **Room 속성**(번호 · `현장사진_동 · 호 · 공간종류`)이 있는지 확인 |
| `serve.mjs` + `viewer-check.html` | 내 컴퓨터에서 뷰어를 띄워 층 고르기 · 방 클릭 · 색칠을 눈으로 확인 |
| `serve.mjs` + `upload-check.html` | <http://localhost:3101/upload-check> — 브라우저에서 서명 주소로 직접 올리기(CORS, 64KB 시험 조각은 확인 뒤 지움)와 뷰어에서 Room의 층 · 면적 · 고유 ID 읽기 확인 (모델 올리기 미리 확인) |
| `aps.mjs` | 공용 (토큰, API 호출) |
| `model.local.json` | 마지막으로 올린 모델 정보. 자동으로 생기고 저장소에 올라가지 않음 |

## 1. Autodesk 앱 등록 (한 번만, 직접)

공식 안내: [Create an App](https://aps.autodesk.com/en/docs/oauth/v2/tutorials/create-app/)

1. **APS 요금제 받기** — <https://aps.autodesk.com> 에 Autodesk 계정으로 로그인 → "It seems you don't have a hub yet" 화면의 **Get an APS plan → View options** → *Autodesk Platform Services cloud APIs*의 **Free → Add to Cart** → 결제 절차
   - 무료 등급은 청구되지 않지만 **본인 확인용으로 결제 수단(카드) 등록이 필요**합니다
2. **Developer Hub 만들기** — <https://manage.autodesk.com> → **Products and Services → Hubs → Create hub** → **APS developer hub** 선택 → 이름(예: `bim-photo`) → **Create and Activate**
3. **앱 만들기** — <https://aps.autodesk.com> → 오른쪽 위 프로필 메뉴 → **My applications** → **Developer Hub** 목록에서 2번의 허브 → **Create application**
   - Name: `bim-photo` / Application Type: **Server-to-Server App**
   - API Access: **Data Management API**, **Model Derivative API** (Viewer 관련 항목이 있으면 함께)
   - **Save changes**
4. **App settings**의 **Client ID**와 **Client Secret**을 저장소 루트 `.env.local`에 적기

```
APS_CLIENT_ID=...
APS_CLIENT_SECRET=...
```

Client Secret은 **채팅 · 저장소 · 브라우저 코드 어디에도 넣지 않습니다.** `.env.local`은 GitHub에 올라가지 않습니다.

## 2. 올리고 변환하기 (10 ~ 20분)

Revit에서 모델을 **저장하고 닫은 뒤** 실행합니다.

```
node tools/aps/upload-model.mjs "C:\Users\...\BIM모델\SnowdonTowers_BIMPhoto.rvt" --site SNOWDON --building 101
```

- 파일은 Autodesk 클라우드에 저장됩니다. **공유가 제한된 도면은 올리지 않습니다** (파일 이름에 "공유X"가 있으면 스크립트가 거부)
- 모델을 고치면 다시 실행합니다. 같은 이름이면 덮어씁니다

### 웹 3D 보기에 연결하기 — `--register`

```
node tools/aps/upload-model.mjs "C:\Users\...\BIM모델\SnowdonTowers_BIMPhoto.rvt" --site SNOWDON --building 101 --register
```

관리자 웹의 **모델 올리기**(V-07)와 같은 일을 스크립트로 합니다 ([데이터 형식 15장](../../docs/data-model.md#15-모델-올리기--공간-자동-등록-결정-d-28)).

1. 현장 관리자로 로그인합니다 — `.env.local`의 `ADMIN_EMAIL` · `ADMIN_PASSWORD`, 없으면 `TEST_ADMIN_*`
2. `models`에 한 줄을 넣습니다 (`uploading`). 관리자인지와 하루 3번 한도는 서버가 검사합니다
3. 파일 이름을 서버 규칙대로 `{site_id}_{model_id}.rvt`로 올리고 변환을 요청합니다 → `translating`, 진행률 갱신
4. 변환이 끝나면 `ready` + 그 현장의 3D 모델로 정합니다. 이전 모델은 서버가 자동으로 내립니다. 실패하면 `failed`와 이유가 남습니다

## 3. 확인하기

```
node tools/aps/check-model.mjs
```

`결과: n / n`이면 층 정보와 Room 속성이 모두 들어 있습니다. 속성 이름(그룹 › 키)이 출력되면 [데이터 형식 13장](../../docs/data-model.md#13-웹-3d-보기가-하는-일-결정-d-23)에 적습니다.

## 4. 뷰어로 보기

```
node tools/aps/serve.mjs
```

브라우저에서 <http://localhost:3101> 을 엽니다.

| 해 볼 것 | 되어야 하는 것 |
|---|---|
| 왼쪽 **층** 목록에서 `L3` | 3층만 남고 위아래 층이 사라짐 |
| 3층에서 308호 욕실 바닥 쪽 클릭 | 오른쪽에 Room 번호 `308-02`, 공간종류 `화장실`, 사진 화면 주소 |
| **시연 공간 칠하기** | 공간종류가 입력된 시연 공간 5개가 주황색 |

안 되는 항목이 있으면 화면을 캡처해 주세요. 결정 D-23의 대안(IFC + 오픈소스 뷰어)으로 바꿀지 판단합니다.
