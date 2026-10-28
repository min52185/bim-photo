# revit-addin — Revit 2026 애드인

Revit에서 방을 클릭하면 그 방 사진을 우측 패널에 보여줍니다. 모델은 수정하지 않습니다 (결정 D-05).

## 필요한 것

- Revit 2026
- Visual Studio 2022 + `.NET 데스크톱 개발` 워크로드
- .NET 8 SDK — 터미널에서 `dotnet --list-sdks` 입력 시 `8.x`가 보여야 함

## 구성 계획

| 부분 | 역할 |
|---|---|
| `IExternalApplication` | Revit 시작 시 도킹 패널 등록, 선택 이벤트 구독 |
| `IDockablePaneProvider` | WPF 패널 — 사진 목록 |
| `SelectionChanged` 핸들러 | 선택 → 방 판별 → 서버 조회 → 패널 갱신 |
| 방 판별 | Room 직접 선택 / 다른 요소는 위치로 `GetRoomAtPoint` / "위치 찍기" 버튼 (결정 D-07) |
| 캐시 | 받은 썸네일을 로컬 임시 폴더에 저장 |

## 주의

- 인터넷의 Revit API 예제는 대부분 Revit 2024 이전(.NET Framework 4.8) 기준입니다. 그대로 쓰면 빌드되지 않습니다
- 선택 감지는 `Idling`이 아니라 `SelectionChanged`를 씁니다 (결정 D-06)
- 방 식별 키는 `Room.Number`입니다

## 현재 상태

아직 프로젝트를 만들지 않았습니다. 5단계에서 "방을 누르면 번호가 뜬다"까지 먼저 만듭니다.
