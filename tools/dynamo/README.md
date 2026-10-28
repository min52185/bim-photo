# MAGNO JSON → Revit 변환 스크립트 사용법

Revit 2026 / Dynamo (CPython3) 기준

---

## 1. 준비

**새 프로젝트로 시작하세요.** 기존 모델에 돌리면 섞입니다.

1. Revit 2026 실행 → **새로 만들기 → 건축 템플릿**
   - 템플릿이 중요합니다. 빈 템플릿에는 벽 타입·문·창 패밀리가 없어 스크립트가 중단됩니다.
2. 아무 평면도나 열어둡니다.

## 2. Dynamo 설정

1. `Manage(관리)` 탭 → **Dynamo** 실행
2. **New** 로 새 그래프 생성
3. 좌측 검색창에 `Python Script` 입력 → 노드를 캔버스에 끌어다 놓기
4. **노드 우클릭 → Python Engine → `CPython3` 선택**
   - 이게 핵심입니다. IronPython2로 두면 일부 구문에서 오류가 납니다.
5. 노드 더블클릭 → `MAGNO_to_Revit.py` 내용 전체를 붙여넣기 → **Save**
6. 우하단 실행 모드를 **Manual** 로 변경
   - Automatic이면 편집 도중 멋대로 실행됩니다.
7. **Run** 클릭

실행 결과는 Python 노드 출력(OUT)에 로그로 나옵니다. 노드 출력 포트에 마우스를 올리거나 Watch 노드를 연결해 확인하세요.

---

## 3. 단계별로 나눠 실행하세요

스크립트 상단 설정 블록에서 단계를 켜고 끌 수 있습니다.

```python
CREATE_LEVELS   = True
CREATE_WALLS    = True
CREATE_ROOMS    = True
CREATE_OPENINGS = False
```

**1회차 — 층과 벽만**

```python
CREATE_LEVELS = True ; CREATE_WALLS = True
CREATE_ROOMS  = False ; CREATE_OPENINGS = False
```

확인할 것:
- 프로젝트 탐색기에 `1F`, `2F` 레벨 생성 (2F는 EL 3000mm)
- 3D 뷰(`기본 3D 뷰`)에서 벽 약 682개
- 로그에 `생성된 벽 타입 N종`

여기서 **벽 위치와 두께가 도면과 맞는지 눈으로 확인**하세요. MAGNO가 자기 출력물을 `draft_requires_review`로 표시해 두었기 때문에 이 검수가 필요합니다.

**2회차 — 방 배치**

```python
CREATE_ROOMS = True
```

확인할 것:
- `View → Schedules → Schedule/Quantities → Rooms` 로 일람표 생성
- **총 135개** (1F 30, 2F 105) 가 나오면 성공
- 번호는 1F가 101~, 2F가 201~ 로 자동 부여됩니다

**3회차 — 문·창 (선택)**

```python
CREATE_OPENINGS = True
```

문 223개, 창 26개를 시도합니다. 실패가 많아도 모델 자체에는 문제가 없으니, 발표 일정이 급하면 건너뛰셔도 됩니다.

---

## 4. 실제 호실번호 넣기

스크립트가 `rooms_mapping.csv` 를 만듭니다.

```
space_id,level,number,name,area_m2,cx_mm,cy_mm,revit_id
"1F__sw1","1F","101","","37.89","51246.8","34461.3","123456"
```

1. 엑셀로 열어 **`number` 열을 실제 호실번호로 수정**
   - `area_m2`(면적)와 `name`을 단서로 어느 방인지 찾으면 됩니다
   - 이름이 있는 방 40개(Corridor, Lobby, WC, 전시실 등)가 위치 파악에 도움이 됩니다
2. 저장 후 스크립트 상단에 경로 지정

```python
ROOM_NUMBER_CSV = r"C:\Users\Nam Kyeong Min\Desktop\시스템설계\rooms_mapping.csv"
```

3. **Room을 전부 지우고** 다시 실행 (`CREATE_ROOMS = True`, 나머지 False)

> **이 `number` 값이 곧 비콘의 Minor 값이 됩니다.** 여기서 정한 번호를 비콘에 그대로 써야 사진-위치 연동이 맞물립니다.

---

## 5. 자주 나는 오류

| 로그 메시지 | 원인 | 해결 |
|---|---|---|
| `Basic 벽 타입이 없습니다` | 빈 템플릿으로 프로젝트 생성 | 건축 템플릿으로 새로 만들기 |
| `두께 N mm 적용 실패` | 벽 타입 레이어가 여러 겹 | 무시 가능. 기본 두께로 생성됨 |
| `평면뷰를 만들 수 없어 건너뜀` | FloorPlan 뷰 타입 없음 | 건축 템플릿 사용 |
| Room 실패가 많음 | 경계선이 안 닫힘 | 로그의 `방 경계선 N/M` 비교 |
| `문/창 패밀리가 로드되어 있지 않습니다` | 패밀리 미로드 | `Insert → Load Family` 로 문·창 추가 |

**Room이 중복 번호로 거부되는 경우**, 스크립트가 Revit이 실제로 매긴 번호를 읽어 CSV에 기록하므로 CSV와 모델은 항상 일치합니다.

---

## 6. 되돌리기

잘못 실행했으면 `Ctrl+Z` 로 취소됩니다. Dynamo 실행 1회가 트랜잭션 여러 개라 **여러 번 눌러야** 합니다. 깔끔하게 하려면 저장하지 말고 프로젝트를 닫은 뒤 다시 시작하세요.

---

## 7. 다음 단계

이 스크립트로 Room이 들어가면, 사진-위치 연동 시스템의 BIM 측 토대가 완성됩니다.

```
Room.Number (101, 102 …)
        ↕  1:1 매칭
비콘 Minor 값
        ↕
사진 DB의 room 키
```

이후 만들 Revit 애드인은 `Document.GetRoomAtPoint()` 또는 Room.Number 조회로 사진을 찾아 표시하게 됩니다.

---

powered by MAGNO
