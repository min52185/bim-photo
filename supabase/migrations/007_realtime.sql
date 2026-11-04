-- 007 사진 기록이 바뀌면 열려 있는 화면에 알린다 (결정 D-45)
-- 사진 화면 · 3D 보기 · Revit 패널이 새로고침을 누르지 않아도 새 사진 · 조치 완료 · 고치기 · 취소를 받는다.
--
-- Supabase Realtime 의 Postgres Changes 는 알림을 받는 사람마다 photos 의 읽기 권한(RLS)을 다시 검사한다.
-- 그래서 감리 회원은 감리 사진의 변경만 받고, 다른 현장 사람은 아무것도 받지 않는다 (D-26, D-35).
-- 화면은 알림을 받으면 서버에서 목록을 다시 읽는다. 알림의 내용은 쓰지 않는다.
--
-- 여러 번 실행해도 된다.

do $$
begin
  if not exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    create publication supabase_realtime;
  end if;
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'photos'
  ) then
    alter publication supabase_realtime add table public.photos;
  end if;
end $$;

-- 확인: 아래가 한 줄 나오면 된다
select schemaname, tablename from pg_publication_tables
where pubname = 'supabase_realtime' and tablename = 'photos';
