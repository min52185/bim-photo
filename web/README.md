# web — 사진 업로드 웹

QR로 열리는 모바일 웹페이지입니다. 6단계에서 Next.js로 만듭니다.

## 하는 일

- 주소의 방 정보로 현재 방 표시 (`/u?room=308`)
- 카메라 촬영 (`<input type="file" accept="image/*" capture="environment">`)
- 보드판 정보 합성과 압축 (Canvas)
- Supabase에 업로드

## 필요한 것

- Node.js 20 이상
- Supabase 프로젝트 URL과 anon 키 → `.env.local`에 저장 (저장소에 올리지 않음)
- 카메라 기능은 HTTPS에서만 동작합니다. 배포는 Vercel 등 HTTPS가 기본인 곳에

## 지켜야 할 것

- 오태깅 방지 (결정 D-10): 현재 방 크게 표시, 일정 시간 후 재스캔, 업로드 직전 확인
- 브라우저 코드에는 anon 키만 씁니다

## 현재 상태

아직 프로젝트를 만들지 않았습니다. 3단계 `docs/data-model.md`가 확정된 뒤 시작합니다.
