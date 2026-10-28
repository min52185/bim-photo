# 데이터 형식

웹과 Revit 애드인이 함께 쓰는 **공통 약속**입니다. 바꿀 땐 이 문서를 먼저 고치고 코드를 맞춥니다.

---

## 1. 방 식별 키

- 키는 Revit의 **`Room.Number`** 를 그대로 씁니다
- **문자열**로 다룹니다. Snowdon Towers에는 `101` 외에 `P01`, `E1`, `S1` 같은 번호가 있습니다
- 대소문자·공백을 바꾸지 않습니다. 앞뒤 공백만 제거합니다

---

## 2. 테이블

### rooms — 방 목록

Revit 일람표(`supabase/seed/rooms.csv`)에서 만듭니다.

| 필드 | 형식 | 필수 | 설명 |
|---|---|---|---|
| `room_number` | text | ✅ 기본키 | Revit `Room.Number` (예: `101`, `P01`) |
| `name` | text | | 방 이름 (예: `Café`) |
| `level` | text | | Revit 레벨 이름 (예: `L1 - Block 35`) |
| `area_m2` | numeric | | 면적 ㎡. 원본 SF × 0.092903 |
| `qr_code` | text | 고유 | 실서비스용 무작위 코드 (D-11). 시연에선 비워 둠 |
| `created_at` | timestamptz | 자동 | |

### photos — 사진 기록

| 필드 | 형식 | 필수 | 설명 |
|---|---|---|---|
| `id` | uuid | ✅ 기본키 | 웹에서 생성 (저장 경로에도 사용) |
| `room_number` | text | ✅ | `rooms.room_number` 참조 |
| `taken_at` | timestamptz | ✅ | 촬영 시각 (폰 기준) |
| `uploaded_at` | timestamptz | 자동 | 서버 저장 시각 |
| `uploader` | text | | 작성자 이름 |
| `project_name` | text | | 보드판: 공사명 |
| `work_type` | text | | 보드판: 공종 (예: `안전시설`, `철근`) |
| `note` | text | | 보드판: 내용 (예: `안전난간 미흡`) |
| `original_path` | text | ✅ | 원본 저장 경로 |
| `display_path` | text | ✅ | 표시용 (긴변 1920px) |
| `thumb_path` | text | ✅ | 썸네일 (긴변 400px) |
| `status` | text | 기본 `open` | `open` 조치 전 / `resolved` 조치 완료 |

보드판 위치 칸은 따로 두지 않습니다. `room_number`와 `rooms.name`으로 화면에 합성합니다.

---

## 3. 사진 저장 경로 (Supabase Storage)

버킷 이름: **`photos`**

```
original/{room_number}/{id}.jpg
display/{room_number}/{id}.jpg
thumb/{room_number}/{id}.jpg
```

예: `thumb/101/3f2a…c9.jpg`

- 보드판 합성은 **display · thumb에만** 합니다. 원본은 증빙용으로 손대지 않고 그대로 둡니다 (D-09)
- 형식은 JPEG, 품질 0.8
- **DB가 이 경로 규칙을 검사합니다.** 경로가 `{종류}/{room_number}/{id}.jpg`와 다르면 저장이 거부됩니다 (`001_init.sql`)
- 버킷은 공개(썸네일을 키 없이 열 수 있음), 장당 최대 20MB, 이미지 형식만 받습니다
- 공개 키로는 같은 경로에 다시 올려 **덮어쓸 수 없습니다.** 원본 보존을 위해서입니다

---

## 4. QR 주소

```
https://<사이트 주소>/u?room={room_number}
```

- 예: `https://bim-photo.vercel.app/u?room=101` (도메인은 배포 후 확정)
- 번호는 URL 인코딩합니다
- 실서비스에서는 `/u?c={qr_code}` 로 바꿉니다 (D-11)

---

## 5. 웹이 하는 일

1. 주소의 `room`으로 `rooms`를 조회해 방 이름·층 표시. 없는 번호면 오류 화면
2. 현재 방을 기기에 저장 (30분 후 만료, D-10)
3. 촬영 → 3종 이미지 생성 → Storage 업로드 3건
4. `photos`에 1행 추가

## 6. 애드인이 하는 일

선택한 방의 `Room.Number`로 조회합니다. **읽기만** 합니다.

```
GET {SUPABASE_URL}/rest/v1/photos
    ?room_number=eq.{번호}
    &order=taken_at.desc
    &select=id,taken_at,uploader,work_type,note,status,thumb_path,display_path
헤더: apikey: {ANON_KEY}
```

썸네일 주소:
```
{SUPABASE_URL}/storage/v1/object/public/photos/{thumb_path}
```

---

## 7. 접근 권한 (시연 기준)

| 대상 | rooms | photos | Storage |
|---|---|---|---|
| anon (웹·애드인) | 읽기 | 읽기 · 추가 | 읽기 · 업로드 |
| 수정 · 삭제 | 금지 | 금지 | 금지 |

시연용으로 단순하게 둡니다. 실서비스에선 로그인 사용자만 업로드하도록 바꿉니다.

---

## 8. 시연 후보 방

이름이 분명하고 같은 층에 모여 있어 QR 시연에 좋습니다.

| 번호 | 이름 | 층 |
|---|---|---|
| 101 | Café | L1 - Block 35 |
| 102 | Café Kitchen | L1 - Block 35 |
| 103 | Outdoor Covered Dining | L1 - Block 35 |
| P01 | Parking Garage | Parking |

같은 층 2개(101·102)로 "방 구분", 다른 층(P01)으로 "층 구분"을 보여줄 수 있습니다.
