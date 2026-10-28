-- ============================================================
-- 001_init.sql — 설계 v1 (방 번호 하나로 구분, 공개 키로 업로드)
--
-- ⚠ 기록용입니다. 지금 서버는 002_v2.sql 을 씁니다.
--   v2가 적용된 뒤에 이 파일을 실행하면 공개 키 업로드 권한이 다시 열리므로,
--   아래 검사에서 자동으로 멈춥니다.
-- ============================================================

do $$
begin
  if to_regclass('public.sites') is not null then
    raise exception '001_init.sql 은 v1 전용입니다. 이미 v2(002_v2.sql)가 적용돼 있어 실행하지 않습니다';
  end if;
end $$;


-- ---------- 1. rooms : 방 목록 (= Revit Room.Number) ----------
create table if not exists public.rooms (
  room_number text primary key
    check (room_number <> '' and room_number = btrim(room_number)),
  name        text,
  level       text,
  area_m2     numeric(10, 2),
  qr_code     text unique,                -- 실서비스용 무작위 코드 (D-11). 시연에선 비움
  created_at  timestamptz not null default now()
);


-- ---------- 2. photos : 사진 기록 ----------
create table if not exists public.photos (
  id            uuid primary key default gen_random_uuid(),   -- 보통 웹에서 생성해 보냄
  room_number   text not null references public.rooms (room_number),
  taken_at      timestamptz not null,
  uploaded_at   timestamptz not null default now(),
  uploader      text,
  project_name  text,                     -- 보드판: 공사명
  work_type     text,                     -- 보드판: 공종
  note          text,                     -- 보드판: 내용
  original_path text not null,
  display_path  text not null,
  thumb_path    text not null,
  status        text not null default 'open'
    check (status in ('open', 'resolved')),

  -- 저장 경로 규칙 {종류}/{room_number}/{id}.jpg (data-model.md 3장). 어긋나면 저장 거부
  constraint photos_original_path_rule check (original_path = 'original/' || room_number || '/' || id || '.jpg'),
  constraint photos_display_path_rule  check (display_path  = 'display/'  || room_number || '/' || id || '.jpg'),
  constraint photos_thumb_path_rule    check (thumb_path    = 'thumb/'    || room_number || '/' || id || '.jpg')
);

-- 애드인 조회 (room_number=eq.X & order=taken_at.desc) 용
create index if not exists photos_room_taken_idx on public.photos (room_number, taken_at desc);


-- ---------- 3. 접근 권한 (data-model.md 7장) ----------
-- 공개 키(anon)로는 읽기와 추가만 된다. 수정 · 삭제는 막는다.
alter table public.rooms  enable row level security;
alter table public.photos enable row level security;

grant usage on schema public to anon, authenticated;
revoke all on public.rooms, public.photos from anon, authenticated;
grant select         on public.rooms  to anon, authenticated;
grant select, insert on public.photos to anon, authenticated;

drop policy if exists rooms_read on public.rooms;
create policy rooms_read on public.rooms
  for select to anon, authenticated
  using (true);

drop policy if exists photos_read on public.photos;
create policy photos_read on public.photos
  for select to anon, authenticated
  using (true);

drop policy if exists photos_add on public.photos;
create policy photos_add on public.photos
  for insert to anon, authenticated
  with check (status = 'open');           -- 새 사진은 항상 '조치 전'


-- ---------- 4. 사진 저장소 (Storage 버킷) ----------
-- 공개 버킷: 썸네일 주소를 키 없이 열 수 있다 (애드인 · 웹 표시용)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('photos', 'photos', true, 20971520, array['image/*'])   -- 장당 최대 20MB
on conflict (id) do update
  set public             = excluded.public,
      file_size_limit    = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists photos_bucket_read on storage.objects;
create policy photos_bucket_read on storage.objects
  for select to anon, authenticated
  using (bucket_id = 'photos');

-- 업로드는 original / display / thumb 폴더에만. 덮어쓰기(update) · 삭제 정책은 두지 않는다
drop policy if exists photos_bucket_upload on storage.objects;
create policy photos_bucket_upload on storage.objects
  for insert to anon, authenticated
  with check (
    bucket_id = 'photos'
    and (storage.foldername(name))[1] in ('original', 'display', 'thumb')
  );


-- REST API가 새 테이블을 바로 인식하도록
notify pgrst, 'reload schema';
