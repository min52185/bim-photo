-- ============================================================
-- 002_v2.sql — 설계 v2: 현장 › 동 › 층 › 호 › 공간, 로그인, 분류
-- 기준 문서: docs/data-model.md (v2)
--
-- 실행: Supabase 대시보드 → SQL Editor 에 붙여넣고 Run
--
-- ⚠ v1 테이블(rooms, photos)이 남아 있으면 지우고 v2로 바꿉니다 (v1에는 테스트 데이터뿐)
--   v2가 이미 적용된 뒤에 다시 실행하면 v2 데이터는 건드리지 않습니다
-- ============================================================


-- ---------- 0. v1 정리 (v1이 있을 때만) ----------
do $$
begin
  if exists (select 1 from information_schema.columns
             where table_schema = 'public' and table_name = 'photos' and column_name = 'room_number') then
    drop table public.photos cascade;
    drop table if exists public.rooms cascade;
    raise notice 'v1 테이블(rooms, photos)을 지웠습니다';
  end if;
end $$;

-- v1 저장소 정책: 공개 키로 누구나 업로드하던 것
drop policy if exists photos_bucket_upload on storage.objects;


-- ---------- 1. QR 코드 생성 ----------
-- 무작위 8자. 헷갈리는 글자(0 O 1 I L)는 뺌
create or replace function public.new_tag_code() returns text
language sql volatile as $$
  select string_agg(
           substr('ABCDEFGHJKMNPQRSTUVWXYZ23456789',
                  (get_byte(uuid_send(gen_random_uuid()), 0) % 31) + 1, 1), '')
  from generate_series(1, 8);
$$;


-- ---------- 2. 테이블 ----------

-- 현장. code = Revit 프로젝트 번호
create table if not exists public.sites (
  id          uuid primary key default gen_random_uuid(),
  code        text not null unique check (code <> '' and code = btrim(code)),
  name        text not null,
  created_at  timestamptz not null default now()
);

-- 사용자 이름 (보드판 "작성자")
create table if not exists public.profiles (
  user_id       uuid primary key references auth.users (id) on delete cascade,
  display_name  text not null check (btrim(display_name) <> '')
);

-- 현장 구성원
create table if not exists public.site_members (
  site_id  uuid not null references public.sites (id) on delete cascade,
  user_id  uuid not null references auth.users (id) on delete cascade,
  role     text not null default 'member' check (role in ('admin', 'member')),
  primary key (site_id, user_id)
);

-- 동
create table if not exists public.buildings (
  id       uuid primary key default gen_random_uuid(),
  site_id  uuid not null references public.sites (id),
  code     text not null check (code <> '' and code = btrim(code)),
  name     text not null,
  unique (site_id, code),
  unique (id, site_id)
);

-- 공간 = Revit Room 하나 = 위치의 최소 단위
create table if not exists public.spaces (
  id               uuid primary key default gen_random_uuid(),
  site_id          uuid not null,
  building_id      uuid not null,
  room_number      text not null check (room_number <> '' and room_number = btrim(room_number)),
  name             text not null,
  level            text,
  unit             text check (unit is null or (unit <> '' and unit = btrim(unit))),   -- 호. 공용부는 null
  space_type       text,
  area_m2          numeric(10, 2),
  revit_unique_id  text,
  created_at       timestamptz not null default now(),
  foreign key (building_id, site_id) references public.buildings (id, site_id),
  unique (building_id, room_number),
  unique (id, site_id)
);

-- 위치 표식 (QR · 비콘). 한 공간에 여러 개 가능
create table if not exists public.location_tags (
  id          uuid primary key default gen_random_uuid(),
  site_id     uuid not null,
  space_id    uuid not null,
  kind        text not null default 'qr' check (kind in ('qr', 'beacon')),
  code        text not null default public.new_tag_code() check (code <> ''),
  active      boolean not null default true,
  created_at  timestamptz not null default now(),
  foreign key (space_id, site_id) references public.spaces (id, site_id),
  unique (kind, code),
  unique (id, space_id)
);

-- 공종 목록 (현장별)
create table if not exists public.work_types (
  id          uuid primary key default gen_random_uuid(),
  site_id     uuid not null references public.sites (id) on delete cascade,
  name        text not null check (btrim(name) <> ''),
  sort_order  int not null default 0,
  unique (site_id, name)
);

-- 사진 기록
create table if not exists public.photos (
  id               uuid primary key default gen_random_uuid(),
  site_id          uuid not null,
  space_id         uuid not null,
  tag_id           uuid,
  taken_at         timestamptz not null,                       -- 폰 기준
  uploaded_at      timestamptz not null default now(),          -- 서버 기준 (트리거가 덮어씀)
  uploader_id      uuid not null default auth.uid(),            -- 트리거가 덮어씀
  uploader_name    text not null default '',                    -- 트리거가 덮어씀
  is_construction  boolean not null default false,              -- 분류: 시공
  is_safety        boolean not null default false,              -- 분류: 안전
  is_quality       boolean not null default false,              -- 분류: 품질
  -- 분류 조합 이름. 항상 시공 → 안전 → 품질 순서 (D-18, D-19)
  category_key     text generated always as (
                     rtrim(
                       (case when is_construction then '시공,' else '' end)
                       || (case when is_safety then '안전,' else '' end)
                       || (case when is_quality then '품질,' else '' end),
                       ',')
                   ) stored,
  work_type        text not null check (btrim(work_type) <> ''),
  note             text,
  status           text not null default 'open' check (status in ('open', 'resolved')),
  resolved_at      timestamptz,
  resolved_by      uuid,
  original_path    text not null,
  display_path     text not null,
  thumb_path       text not null,

  constraint photos_category_required check (is_construction or is_safety or is_quality),
  -- 공간은 같은 현장의 공간이어야 함
  constraint photos_space_in_site foreign key (space_id, site_id) references public.spaces (id, site_id),
  -- 표식은 그 공간의 표식이어야 함 (tag_id가 비어 있으면 검사 안 함)
  constraint photos_tag_in_space foreign key (tag_id, space_id) references public.location_tags (id, space_id),
  -- 저장 경로 규칙 {종류}/{site_id}/{id}.jpg (data-model.md 3장)
  constraint photos_original_path_rule check (original_path = 'original/' || site_id || '/' || id || '.jpg'),
  constraint photos_display_path_rule  check (display_path  = 'display/'  || site_id || '/' || id || '.jpg'),
  constraint photos_thumb_path_rule    check (thumb_path    = 'thumb/'    || site_id || '/' || id || '.jpg')
);

create index if not exists photos_space_taken_idx on public.photos (space_id, taken_at desc);
create index if not exists photos_site_taken_idx  on public.photos (site_id, taken_at desc);
create index if not exists spaces_site_idx        on public.spaces (site_id, building_id, level, unit);


-- ---------- 3. 구성원 확인 함수 (접근 권한에서 씀) ----------
create or replace function public.my_site_ids() returns setof uuid
language sql stable security definer set search_path = public as $$
  select site_id from public.site_members where user_id = auth.uid();
$$;

create or replace function public.is_site_member(p_site uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.site_members
                 where site_id = p_site and user_id = auth.uid());
$$;

create or replace function public.is_site_admin(p_site uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.site_members
                 where site_id = p_site and user_id = auth.uid() and role = 'admin');
$$;


-- ---------- 4. 자동으로 채우는 값 (D-17) ----------

-- 사진: 작성자 · 저장 시각 · 상태는 보낸 값과 상관없이 서버가 채운다
create or replace function public.photos_fill_server_values() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_name text;
begin
  new.uploader_id := auth.uid();
  if new.uploader_id is null then
    raise exception '로그인이 필요합니다' using errcode = '42501';
  end if;

  select display_name into v_name from public.profiles where user_id = new.uploader_id;
  if v_name is null then
    raise exception '사용자 이름(profiles)이 등록되지 않았습니다' using errcode = '23502';
  end if;

  new.uploader_name := v_name;
  new.uploaded_at   := now();
  new.status        := 'open';
  new.resolved_at   := null;
  new.resolved_by   := null;
  return new;
end $$;

drop trigger if exists photos_fill_server_values on public.photos;
create trigger photos_fill_server_values
  before insert on public.photos
  for each row execute function public.photos_fill_server_values();

-- 새 계정이 생기면 이름을 자동으로 만든다 (회원가입 메타데이터 display_name → 없으면 이메일 앞부분)
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (user_id, display_name)
  values (new.id,
          coalesce(nullif(btrim(new.raw_user_meta_data ->> 'display_name'), ''),
                   nullif(split_part(coalesce(new.email, ''), '@', 1), ''),
                   '사용자'))
  on conflict (user_id) do nothing;
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();


-- ---------- 5. 공간 등록 (관리자 웹 A-01) ----------
-- 애드인에서 내보낸 공간 목록(data-model.md 11장)의 spaces 배열을 받아
-- 동 · 공간을 만들거나 갱신하고, QR이 없는 공간에 QR 표식을 하나씩 만든다
create or replace function public.register_spaces(p_site_id uuid, p_spaces jsonb)
returns table (buildings_added int, spaces_added int, spaces_updated int, tags_added int)
language plpgsql security definer set search_path = public as $$
declare
  v_b int; v_a int; v_u int; v_t int;
begin
  if not public.is_site_admin(p_site_id) then
    raise exception '현장 관리자만 공간을 등록할 수 있습니다' using errcode = '42501';
  end if;
  if jsonb_typeof(p_spaces) is distinct from 'array' then
    raise exception '공간 목록은 배열이어야 합니다' using errcode = '22023';
  end if;
  if jsonb_array_length(p_spaces) = 0 then
    raise exception '공간 목록이 비어 있습니다' using errcode = '22023';
  end if;
  if exists (select 1 from jsonb_array_elements(p_spaces) e
             where coalesce(btrim(e ->> 'building_code'), '') = ''
                or coalesce(btrim(e ->> 'room_number'), '') = ''
                or coalesce(btrim(e ->> 'name'), '') = '') then
    raise exception '동 코드 · Room 번호 · 이름은 비울 수 없습니다' using errcode = '23502';
  end if;
  if exists (select 1 from jsonb_array_elements(p_spaces) e
             group by btrim(e ->> 'building_code'), btrim(e ->> 'room_number')
             having count(*) > 1) then
    raise exception '같은 동에 같은 Room 번호가 두 번 있습니다' using errcode = '23505';
  end if;

  insert into public.buildings (site_id, code, name)
  select distinct on (btrim(e ->> 'building_code'))
         p_site_id,
         btrim(e ->> 'building_code'),
         coalesce(nullif(btrim(e ->> 'building_name'), ''), btrim(e ->> 'building_code') || '동')
  from jsonb_array_elements(p_spaces) e
  order by btrim(e ->> 'building_code')
  on conflict (site_id, code) do nothing;
  get diagnostics v_b = row_count;

  with src as (
    select b.id                                         as building_id,
           btrim(e ->> 'room_number')                   as room_number,
           btrim(e ->> 'name')                          as name,
           nullif(btrim(e ->> 'level'), '')             as level,
           nullif(btrim(e ->> 'unit'), '')              as unit,
           nullif(btrim(e ->> 'space_type'), '')        as space_type,
           nullif(e ->> 'area_m2', '')::numeric         as area_m2,
           nullif(btrim(e ->> 'revit_unique_id'), '')   as revit_unique_id
    from jsonb_array_elements(p_spaces) e
    join public.buildings b on b.site_id = p_site_id and b.code = btrim(e ->> 'building_code')
  ), up as (
    insert into public.spaces (site_id, building_id, room_number, name, level, unit, space_type, area_m2, revit_unique_id)
    select p_site_id, building_id, room_number, name, level, unit, space_type, area_m2, revit_unique_id
    from src
    on conflict (building_id, room_number) do update
      set name            = excluded.name,
          level           = excluded.level,
          unit            = excluded.unit,
          space_type      = excluded.space_type,
          area_m2         = excluded.area_m2,
          revit_unique_id = excluded.revit_unique_id
    returning (xmax = 0) as inserted
  )
  select count(*) filter (where inserted), count(*) filter (where not inserted)
    into v_a, v_u
  from up;

  insert into public.location_tags (site_id, space_id, kind)
  select sp.site_id, sp.id, 'qr'
  from public.spaces sp
  where sp.site_id = p_site_id
    and not exists (select 1 from public.location_tags t
                    where t.space_id = sp.id and t.kind = 'qr' and t.active);
  get diagnostics v_t = row_count;

  return query select v_b, v_a, v_u, v_t;
end $$;

revoke execute on function public.register_spaces(uuid, jsonb) from public, anon;
grant  execute on function public.register_spaces(uuid, jsonb) to authenticated;


-- ---------- 6. 열람용 뷰 (애드인 R-05 ~ R-08) ----------
-- security_invoker: 읽는 사람의 권한으로 아래 테이블 권한이 적용됨
create or replace view public.photo_list with (security_invoker = true) as
select p.id,
       s.code          as site_code,
       s.name          as site_name,
       b.code          as building_code,
       b.name          as building_name,
       sp.level,
       sp.unit,
       sp.room_number,
       sp.name         as space_name,
       sp.space_type,
       p.site_id,
       p.space_id,
       p.is_construction,
       p.is_safety,
       p.is_quality,
       p.category_key,
       p.work_type,
       p.note,
       p.status,
       p.taken_at,
       p.uploaded_at,
       p.uploader_name,
       p.original_path,
       p.display_path,
       p.thumb_path
from public.photos p
join public.spaces    sp on sp.id = p.space_id
join public.buildings b  on b.id  = sp.building_id
join public.sites     s  on s.id  = p.site_id;


-- ---------- 7. 접근 권한 (data-model.md 10장) ----------
alter table public.sites         enable row level security;
alter table public.profiles      enable row level security;
alter table public.site_members  enable row level security;
alter table public.buildings     enable row level security;
alter table public.spaces        enable row level security;
alter table public.location_tags enable row level security;
alter table public.work_types    enable row level security;
alter table public.photos        enable row level security;

grant usage on schema public to anon, authenticated;
revoke all on public.sites, public.profiles, public.site_members, public.buildings,
              public.spaces, public.location_tags, public.work_types, public.photos,
              public.photo_list
  from anon, authenticated;

-- 보기는 시연 범위에서 공개 (D-15)
grant select on public.sites, public.buildings, public.spaces, public.photos, public.photo_list
  to anon, authenticated;
-- 로그인한 사람만
grant select on public.profiles, public.site_members, public.location_tags, public.work_types
  to authenticated;
-- 사진 추가만. 수정 · 삭제 권한은 아무에게도 주지 않음 (D-09)
grant insert on public.photos to authenticated;

drop policy if exists sites_read on public.sites;
create policy sites_read on public.sites for select to anon, authenticated using (true);

drop policy if exists buildings_read on public.buildings;
create policy buildings_read on public.buildings for select to anon, authenticated using (true);

drop policy if exists spaces_read on public.spaces;
create policy spaces_read on public.spaces for select to anon, authenticated using (true);

drop policy if exists photos_read on public.photos;
create policy photos_read on public.photos for select to anon, authenticated using (true);

drop policy if exists profiles_read_own on public.profiles;
create policy profiles_read_own on public.profiles for select to authenticated
  using (user_id = auth.uid());

drop policy if exists members_read on public.site_members;
create policy members_read on public.site_members for select to authenticated
  using (user_id = auth.uid() or public.is_site_admin(site_id));

drop policy if exists tags_read_member on public.location_tags;
create policy tags_read_member on public.location_tags for select to authenticated
  using (public.is_site_member(site_id));

drop policy if exists work_types_read_member on public.work_types;
create policy work_types_read_member on public.work_types for select to authenticated
  using (public.is_site_member(site_id));

-- 사진 추가: 그 현장 구성원만, 본인 이름으로, 조치 전 상태로 (트리거가 채운 뒤 검사됨)
drop policy if exists photos_add on public.photos;
drop policy if exists photos_add_member on public.photos;
create policy photos_add_member on public.photos for insert to authenticated
  with check (public.is_site_member(site_id)
              and uploader_id = auth.uid()
              and status = 'open');


-- ---------- 8. 사진 저장소 ----------
-- v1에서 만든 photos 버킷을 그대로 씀 (공개: 썸네일 주소를 키 없이 열 수 있음)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('photos', 'photos', true, 20971520, array['image/*'])     -- 장당 최대 20MB
on conflict (id) do update
  set public             = excluded.public,
      file_size_limit    = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists photos_bucket_read on storage.objects;
create policy photos_bucket_read on storage.objects
  for select to anon, authenticated
  using (bucket_id = 'photos');

-- 업로드: {original|display|thumb}/{내가 속한 현장 id}/… 에만. 덮어쓰기(update) · 삭제 정책은 두지 않음
drop policy if exists photos_bucket_upload_member on storage.objects;
create policy photos_bucket_upload_member on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'photos'
    and (storage.foldername(name))[1] in ('original', 'display', 'thumb')
    and (storage.foldername(name))[2] in (select id::text from public.my_site_ids() as id)
  );


-- REST API가 바뀐 테이블을 바로 인식하도록
notify pgrst, 'reload schema';

-- 확인: 이 결과가 Run 아래에 표시됩니다
select
  (select count(*) from information_schema.tables
     where table_schema = 'public'
       and table_name in ('sites', 'profiles', 'site_members', 'buildings', 'spaces',
                          'location_tags', 'work_types', 'photos'))           as 테이블수_8이면정상,
  (select count(*) from information_schema.views
     where table_schema = 'public' and table_name = 'photo_list')            as 열람뷰_1,
  to_regclass('public.rooms') is null                                         as v1정리됨_true,
  (select count(*) from pg_policies
     where policyname in ('sites_read', 'buildings_read', 'spaces_read', 'photos_read',
                          'profiles_read_own', 'members_read', 'tags_read_member',
                          'work_types_read_member', 'photos_add_member',
                          'photos_bucket_read', 'photos_bucket_upload_member')) as 정책수_11이면정상;
