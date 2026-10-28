# supabase — DB · 사진 저장소 설정

## 들어갈 것

| 경로 | 내용 | 단계 |
|---|---|---|
| `seed/rooms.csv` | Revit에서 내보낸 방 목록 | 2단계 |
| `migrations/` | 테이블 생성 SQL (rooms, photos) | 4단계 |
| (문서) | Storage 버킷과 접근 정책 설정 | 4단계 |

## 원칙

- 브라우저에는 anon 키만 씁니다. service_role 키는 어디에도 커밋하지 않습니다
- 사진은 원칙적으로 삭제하지 않고 원본 · 표시용 · 썸네일로 계층화합니다 (결정 D-09)

## 현재 상태

비어 있습니다. 데이터 형식은 3단계 `docs/data-model.md`에서 정합니다.
