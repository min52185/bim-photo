# revit-addin — Revit 2026 애드인

Revit에서 방을 클릭하면 그 방 사진을 오른쪽 패널에 보여줍니다. 모델은 수정하지 않습니다 (결정 D-05).

**현재 상태** — 방을 클릭하면 패널에 **Room 번호 · 이름 · 공간종류**와 **현장 › 동 › 층 › 호**가 뜨고, 아래쪽 웹 화면에 **배포된 사이트(https://bim-photo.vercel.app)의 사진 화면**이 열립니다 (13단계). 리본의 **공간 목록 내보내기**로 관리자 웹에 올릴 파일을 만듭니다.

**설계 v2 진행** ([진행 상황](../docs/roadmap.md))

- 8단계: 프로젝트 번호로 현장 판별, Room 파라미터 `현장사진_동` · `현장사진_호` · `현장사진_공간종류` 읽기, 안내 메시지, 공간 목록 내보내기 (R-02 · R-03 · R-11 · R-12) — **완료** (2026-10-29). 패널 표시 확인, 내보내기 공간 56개를 서버 함수로 등록하는 시험 통과
- 13단계: 패널 안 웹 화면(WebView2)을 실제 사이트의 **사진 화면**에 연결 (R-17). 웹 화면을 띄우는 부분은 미리 확인에서 만들어 두었습니다. 사진 목록 · 분류 탭 등은 웹의 사진 화면이 맡습니다 (결정 D-24)
- 애드인은 v2에서도 모델과 서버 모두 **읽기만** 합니다. 모델을 바꾸는 것은 `모델 준비` 버튼뿐입니다 (결정 D-05, D-20, D-22)

## 필요한 것

- Revit 2026
- Visual Studio 2022 + `.NET 데스크톱 개발` 워크로드
- .NET SDK 8 이상 — 터미널에서 `dotnet --list-sdks` 입력 시 `8.x` 또는 `9.x`가 보이면 됨. 애드인은 SDK 버전과 상관없이 `net8.0-windows`로 빌드합니다

## 빌드하고 Revit에 등록하기

1. **Revit을 끈 상태에서** 빌드합니다
   ```
   cd revit-addin
   dotnet build BimPhoto.sln
   ```
   Visual Studio에서 `BimPhoto.sln`을 열고 `빌드`해도 됩니다
2. 빌드가 끝나면 Revit 애드인 목록에 자동 등록됩니다
   - 위치: `%APPDATA%\Autodesk\Revit\Addins\2026\BimPhoto.addin`
   - 이 파일은 각자 컴퓨터의 빌드 결과 DLL을 가리킵니다. 저장소에는 올라가지 않습니다
   - 자동 등록을 끄려면 `dotnet build -p:RegisterAddin=false`
3. Revit 2026을 켭니다. 처음 한 번 **보안 경고**가 뜨면 `항상 로드(Always Load)`를 누릅니다

> Revit이 켜져 있으면 DLL이 잠겨서 다시 빌드할 수 없습니다. 코드를 고칠 때마다 **Revit 끄기 → 빌드 → Revit 켜기** 순서로 합니다.

## Revit에서 확인하기

0. 패널 아래쪽 웹 화면은 **배포된 사이트**의 사진 화면입니다. 인터넷이 되어야 하고, **처음 한 번 패널 안에서 로그인**합니다 (그 현장 구성원만 보기, 결정 D-26). 로그인 상태는 `%LOCALAPPDATA%\BimPhoto\WebView2`에 남아 다음부터는 바로 열립니다
   - 내 컴퓨터의 개발 서버로 시험하려면 Windows 환경 변수 `BIMPHOTO_WEB_URL=http://localhost:3100`을 두고 Revit을 다시 켭니다
   - 다른 사람이 방금 올린 사진은 패널 아래 **새로고침**으로 다시 불러옵니다. 같은 방의 벽 · 문을 눌러서는 다시 불러오지 않습니다 (고른 탭 유지)
1. Snowdon Towers를 엽니다
2. 오른쪽에 **BIM 현장사진** 패널이 보입니다. 안 보이면 리본 **BIM 사진** 탭 → `사진 패널`
3. 평면도나 3D 뷰에서 클릭해봅니다

| 클릭한 것 | 패널에 뜨는 것 |
|---|---|
| 방 (가운데 X 표시 또는 방 태그) | 그 방 — "방을 직접 선택" |
| 문 · 창 · 가구 | 그 요소가 속한 방, 문이면 반대쪽 방도 |
| 벽 | 벽에 붙은 방, 반대쪽 방도 |
| 기둥 등 그 밖의 요소 | 요소 위치의 방 |
| `위치 찍기` 버튼 → 바닥 클릭 | 찍은 지점의 방 |

빈 곳을 눌러 선택이 풀려도 마지막으로 찾은 방은 그대로 보입니다. 패널 맨 아래 회색 글씨 두 줄은 확인용입니다. 위는 웹 화면 주소, 아래는 무엇을 선택했는지입니다.

**안내 메시지 (R-12)** — 사진 화면을 열 수 없으면 웹 화면 자리에 이유가 나옵니다.

| 상황 | 안내 |
|---|---|
| 프로젝트 번호가 비어 있음 | "프로젝트 번호(현장 코드)가 비어 있습니다…" |
| Room에 `현장사진_동`도 없고 프로젝트 정보의 건물 이름도 없음 | "동 정보가 없습니다…" |
| 클릭한 곳에서 방을 못 찾음 | "방을 찾지 못했습니다" + 위치 찍기 안내 |
| 모델에 배치된 Room이 하나도 없음 | "이 모델에는 Room이 없습니다" |
| 서버에 없는 현장 · 공간 | 사진 화면(11단계)이 알려줌 |

## 공간 목록 내보내기 (R-11)

리본 **BIM 사진 → 모델 관리 → 공간 목록 내보내기**. 모델은 바꾸지 않습니다.

1. 열린 모델의 Room을 모읍니다. 배치되지 않았거나 둘러싸이지 않은 Room은 넣지 않습니다
2. 서버가 받지 않는 Room을 미리 뺍니다
   - 동 정보가 없는 Room
   - 같은 동에서 번호가 겹치는 Room (둘 다 뺌)
   - 번호나 이름이 비어 있는 Room
3. 확인 창에서 동별 개수를 보여줍니다. 뺀 목록은 **자세히**를 누르면 보입니다
4. 저장할 곳을 고릅니다. 기본 이름은 `SNOWDON-spaces-20261029.json`, 기본 위치는 모델 파일 옆
5. 이 파일을 관리자 웹 **공간 등록**(10단계)에 올리면 공간과 QR이 만들어집니다

보통은 관리자 웹에서 **모델을 올리면 공간이 자동으로 등록**되므로 이 내보내기는 예비 경로입니다. Autodesk에 올릴 수 없는 모델이거나 변환이 실패했을 때 씁니다 (결정 D-28). 거르는 규칙은 웹의 자동 등록과 같습니다.

파일 형식은 [데이터 형식 11장](../docs/data-model.md#11-공간-목록-내보내기-파일)입니다. UTF-8로 저장하고 한글을 그대로 둡니다.

**바닥을 그냥 클릭하는 건 정확하지 않습니다.** 한 층 바닥이 통째로 하나의 요소인 경우가 많아, 바닥 전체의 가운데 방이 잡힐 수 있습니다. 바닥 위 특정 위치를 원하면 `위치 찍기`를 쓰세요.

## 파일 구성

| 파일 | 역할 |
|---|---|
| `BimPhoto/App.cs` | Revit 시작 시 패널 · 리본 등록, 선택이 바뀌면 방을 찾아 패널 갱신 (`SelectionChanged`, 결정 D-06) |
| `BimPhoto/RoomResolver.cs` | 무엇을 선택하든 방 찾기 (결정 D-07) |
| `BimPhoto/PhotoPane.xaml(.cs)` | 오른쪽 패널 화면. 아래쪽 웹 화면(WebView2)에 찾은 방의 사진 화면을 띄움 (결정 D-24). 문제가 생기면 `%APPDATA%\BimPhoto\webview-log.txt` |
| `BimPhoto/SpaceInfo.cs` | Room → 현장 코드 · 동 · Room 번호 · 이름 · 층 · 호 · 공간종류 읽기, 안내 메시지 (데이터 형식 1장, R-02 · R-12) |
| `BimPhoto/PhotoPageUrl.cs` | 사진 화면 주소 만들기 (데이터 형식 12장). 사이트 주소는 환경 변수 `BIMPHOTO_WEB_URL`, 없으면 배포 사이트 `https://bim-photo.vercel.app` |
| `BimPhoto/SpaceExport.cs` | 공간 목록 모으기 · 뺄 Room 고르기 · JSON 만들기 (데이터 형식 11장, R-11) |
| `BimPhoto/Commands.cs` | 리본 버튼 `사진 패널` · `위치 찍기` · `공간 목록 내보내기` · `모델 준비`, 패널 버튼용 ExternalEvent |
| `BimPhoto/BimPhoto.addin.template` | Revit 등록 파일 양식. 빌드 시 DLL 경로가 채워짐 |
| `BimPhoto/BimPhoto.csproj` | 빌드 설정. Revit API 참조, 자동 등록 |
| `BimPhoto/ModelPrep/SharedParams.cs` | 공유 매개변수 3개 — 고정 GUID, Room에 붙이기 |
| `BimPhoto/ModelPrep/SpaceTypes.cs` | 공간종류 목록, 이름 → 종류 규칙, 기구 · 가구 이름 → 공간의 단서 |
| `BimPhoto/ModelPrep/PrepLogic.cs` | 판단 규칙 (Revit API 없음) — 영역의 소속, 공간 순서 · 이름 추정, 타입 묶기, Room 없는 공간의 이름 · 번호 (결정 D-30, D-31) |
| `BimPhoto/ModelPrep/PrepPlanner.cs` | 분석 — 층마다 빈 영역 시험 배치 → 경계 · 문 · 기구 읽기 → 되돌리고 타입 · 예외 · 공용부 · 실별 Room으로 나눠 미리보기 만들기 |
| `BimPhoto/ModelPrep/ScopeWindow.xaml(.cs)` | 모델 전체 검사 전 층 고르기, Room 없는 공간만 찾기 |
| `BimPhoto/ModelPrep/PrepWindow.xaml(.cs)` | 미리보기 창 — 타입마다 공간 표 · 평면 그림, 예외 · Room 없는 공간 · 공용부 · 실별 Room 탭. 타입에서 고친 값을 세대 줄 전체로 옮겨 적용 |
| `BimPhoto/ModelPrep/PrepApplier.cs` | 적용 — 세 단계를 한 묶음으로, Ctrl+Z 한 번 |

**모델을 바꾸는 코드는 `ModelPrep/`의 모델 준비 명령에만 있습니다** (결정 D-22). 사진 보기와 내보내기 명령은 모두 `TransactionMode.ReadOnly`이고, 여기에 트랜잭션을 추가하지 마세요.

## 모델 준비 (R-16)

리본 **BIM 사진 → 모델 관리 → 모델 준비**. 사용법은 [Revit 작업 안내](../docs/revit-model-guide.md) 6-2.

| 순서 | 하는 일 | 모델 |
|---|---|---|
| 1 | 고른 Room(선택 또는 바닥 찍기)을 세대 · 공용부로 나눔 (이름 규칙) | 안 바뀜 |
| 2 | 분석 — 세대 안 룸 경계 꺼진 벽을 시험으로 켜고, 빈 영역에 Room을 시험 배치, 문 양쪽 Room(위치 계산 + `FromRoom` · `ToRoom`)으로 세대 연결, 위생기구로 화장실 추정. 기록은 `%APPDATA%\BimPhoto\prep-log.txt` | 시험 후 **되돌림** |
| 3 | 미리보기 — 사람이 확인 · 수정 | 안 바뀜 |
| 4 | 적용 — 프로젝트 정보 → 공유 매개변수 → 세대 안 벽 룸 경계 → 공간. TransactionGroup 하나로 묶음 | **바뀜**, Ctrl+Z 한 번 |

`Program Files`의 원본 샘플에서는 실행되지 않습니다.

## 등록 해제

`%APPDATA%\Autodesk\Revit\Addins\2026\BimPhoto.addin` 파일을 지우면 다음에 Revit을 켤 때부터 로드되지 않습니다.

## 주의

- 인터넷의 Revit API 예제는 대부분 Revit 2024 이전(.NET Framework 4.8) 기준입니다. 그대로 쓰면 빌드되지 않습니다
- 방 식별 키는 `Room.Number`입니다
- `Room.Name`은 "이름 번호"를 합친 값을 돌려줍니다. 이름만 필요하면 `ROOM_NAME` 파라미터를 읽습니다
- 바닥 높이의 점은 방 부피 밖으로 판정될 수 있어, 방을 찾을 때 점을 30cm 위로 띄웁니다

## 확인된 빌드 환경 (2026-10-28)

| 항목 | 확인 결과 |
|---|---|
| Revit 2026이 쓰는 .NET | `net8.0` (Microsoft.WindowsDesktop.App 8.0) |
| 빌드 대상 | `net8.0-windows`, `UseWPF`, `x64` |
| SDK | 9.0.320 으로 `net8.0-windows` 빌드 성공 |
| 참조 | `RevitAPI.dll`, `RevitAPIUI.dll` — `C:\Program Files\Autodesk\Revit 2026\` 폴더, `Private=false` (복사하지 않음) |
| 웹 화면 | Revit 2026 폴더의 `Microsoft.Web.WebView2.Core` · `.Wpf` 1.0.2478.35 참조, `Private=false`. Revit 2026.2 · 런타임 156.0.4314.50에서 표시 확인 (2026-10-29) |
| 컴파일로 존재 확인한 API | `UIControlledApplication.SelectionChanged`, `SelectionChangedEventArgs.GetSelectedElements()` · `GetDocument()`, `RegisterDockablePane`, `IDockablePaneProvider`, `Room.Number`, `Document.GetRoomAtPoint`, `FamilyInstance.Room` · `ToRoom` · `FromRoom`, `Selection.PickObject(PointOnElement)` |

Revit DLL이 참조하는 `System.Drawing` · `Microsoft.VisualBasic` 버전이 .NET 8과 달라 `MSB3277` 경고가 납니다. 실행에는 영향이 없어 `BimPhoto.csproj`에서 메시지로 낮춰 두었습니다.
