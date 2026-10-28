# supabase — DB · 사진 저장소 설정

> **이 폴더는 아직 v1입니다.** 방 번호 하나로 구분하고, 공개 키로 업로드하는 설계입니다. 설계 v2([데이터 형식](../docs/data-model.md): 현장 › 동 › 층 › 호 › 공간, 로그인한 구성원만 업로드)로 바꾸는 작업은 [진행 상황](../docs/roadmap.md) 7단계에서 합니다. 아래 내용은 v1 기준입니다.

## 파일

| 경로 | 내용 |
|---|---|
| `migrations/001_init.sql` | 테이블(rooms, photos) · 접근 권한 · 사진 저장소(`photos` 버킷) |
| `seed/rooms.csv` | Revit에서 내보낸 방 목록 원본 (Snowdon Towers, 54개) |
| `seed/csv_to_sql.mjs` | rooms.csv → rooms.sql 변환기 |
| `seed/rooms.sql` | 방 목록 입력 SQL (자동 생성, 직접 고치지 않음) |
| `test/smoke-test.mjs` | 연결 테스트 — 업로드 · 조회 · 차단 동작 확인 |
| `test/test-photo.jpg` | 테스트용 사진 |

## 처음 설정하기 (프로젝트당 한 번)

1. Supabase에서 프로젝트 생성 — Region은 `Northeast Asia (Seoul)`
2. 저장소 최상위에 `.env.local` 만들기 — `.env.example` 참고. **URL 끝에 `/rest/v1`을 붙이지 않습니다**
3. 대시보드 왼쪽 **SQL Editor** → `migrations/001_init.sql` 내용을 붙여넣고 **Run**
4. 이어서 `seed/rooms.sql` 내용을 붙여넣고 **Run** → 결과 표가 아래와 같으면 정상

   | rooms_방개수 | photos_사진수 | photos_버킷_공개 | 정책수_5여야정상 |
   |---|---|---|---|
   | 54 | 0 | true | 5 |

5. 연결 테스트
   ```
   node supabase/test/smoke-test.mjs
   ```
   마지막 줄이 `결과: 16 / 16 통과`면 끝

두 SQL 파일은 여러 번 실행해도 안전합니다.

## 방 목록을 바꿨을 때

Revit에서 `rooms.csv`를 다시 내보냈다면

```
node supabase/seed/csv_to_sql.mjs
```

를 실행한 뒤 `seed/rooms.sql`을 SQL Editor에서 다시 실행합니다. 목록에서 빠진 방은 DB에서 자동으로 지워지지 않습니다. 그 방에 사진이 연결돼 있을 수 있기 때문입니다.

## 테스트 데이터 지우기 (시연 전)

연결 테스트는 101호에 사진 1장을 남깁니다. 공개 키로는 지울 수 없게 설계했으므로 대시보드에서 지웁니다.

1. **Storage** → `photos` 버킷 → `original` · `display` · `thumb` 각 폴더의 `101` 안에서 테스트 파일 삭제 (파일 이름 = 테스트 사진 id)
2. **SQL Editor**에서
   ```sql
   delete from public.photos where uploader = '연결 테스트';
   ```

사진 파일은 SQL이 아니라 **Storage 화면에서** 지우세요. `storage.objects`를 SQL로 지우면 목록에서만 사라지고 실제 파일은 남습니다.

## 원칙

- 브라우저와 애드인에는 **공개 키(anon / publishable)만** 씁니다. secret · service_role 키는 어디에도 넣지 않습니다
- 공개 키로는 **읽기와 추가만** 됩니다. 기록 수정 · 삭제, 사진 덮어쓰기 · 삭제는 막혀 있습니다. 사진은 증빙 자료이기 때문입니다 (결정 D-09)
- 시연용 설정입니다. 실서비스에서는 로그인한 사용자만 올리도록 바꿉니다
- 무료 프로젝트는 7일 동안 쓰지 않으면 일시정지됩니다. 발표 전날 대시보드에서 켜져 있는지 확인하세요
