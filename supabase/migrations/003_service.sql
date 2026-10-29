-- ============================================================
-- 003_service.sql — 서비스 기능: 현장 만들기 · 초대 · 3D 모델 · 보기 권한 (결정 D-25 ~ D-28)
-- 기준 문서: docs/data-model.md 2 · 10 · 14 ~ 16장
--
-- 실행: Supabase 대시보드 → SQL Editor 에 붙여넣고 Run. 여러 번 실행해도 안전합니다
--
-- ⚠ 먼저 002_v2.sql 이 적용돼 있어야 합니다
-- ⚠ 이 파일부터 보기도 그 현장 구성원만 합니다 (D-26). 002를 다시 실행하면 보기가 다시 공개되므로,
--   그때는 이 파일도 다시 실행하세요
-- ============================================================


do $$
begin
  if to_regclass('public.site_members') is null then
    raise exception '먼저 002_v2.sql 을 실행하세요';
  end if;
end $$;


-- ---------- 1. 현장: 만든 사람, 코드 규칙 ----------

-- 화면에서 현장을 만든 사람 (C-03). 무료 등급 한도를 셀 때 씀. SQL로 넣은 현장은 비어 있음
alter table public.sites
  add column if not exists created_by uuid references auth.users (id) on delete set null;

-- 현장 코드 = Revit 프로젝트 번호. 영문 대문자 · 숫자 · '-', 2 ~ 20자
-- not valid: 이미 있는 현장은 검사하지 않고, 새로 넣거나 바꾸는 값만 검사
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'sites_code_rule') then
    alter table public.sites
      add constraint sites_code_rule check (code ~ '^[A-Z0-9][A-Z0-9-]{1,19}$') not valid;
  end if;
end $$;


-- ---------- 2. 초대 (A-03, D-27) ----------

-- 초대 링크에 넣는 무작위 값 (32자, 122비트)
create or replace function public.new_invite_token() returns text
language sql volatile as $$
  select replace(gen_random_uuid()::text, '-', '');
$$;

create table if not exists public.invitations (
  id           uuid primary key default gen_random_uuid(),
  site_id      uuid not null references public.sites (id) on delete cascade,
  email        text not null check (email = lower(btrim(email)) and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  role         text not null default 'member' check (role in ('admin', 'member')),
  token        text not null unique default public.new_invite_token(),
  created_by   uuid references auth.users (id) on delete set null,
  created_at   timestamptz not null default now(),
  expires_at   timestamptz not null default now() + interval '7 days',
  accepted_at  timestamptz,
  accepted_by  uuid references auth.users (id) on delete set null
);

-- 같은 현장 · 같은 이메일에 아직 받지 않은 초대는 하나만
create unique index if not exists invitations_one_open
  on public.invitations (site_id, email) where accepted_at is null;


-- ---------- 3. 3D 모델 (V-05, V-07, D-28) ----------

create table if not exists public.models (
  id                     uuid primary key default gen_random_uuid(),
  site_id                uuid not null references public.sites (id) on delete cascade,
  name                   text not null check (btrim(name) <> ''),
  default_building_code  text not null check (default_building_code <> '' and default_building_code = btrim(default_building_code)),
  object_key             text not null unique,
  aps_urn                text,
  status                 text not null default 'uploading'
                           check (status in ('uploading', 'translating', 'ready', 'failed')),
  progress               int not null default 0 check (progress between 0 and 100),
  error                  text,
  active                 boolean not null default false,
  spaces_registered_at   timestamptz,
  uploaded_by            uuid default auth.uid() references auth.users (id) on delete set null,
  created_at             timestamptz not null default now(),

  -- Autodesk 저장소 안의 파일 이름 {site_id}_{id}.rvt (data-model.md 2장)
  constraint models_object_key_rule check (object_key = site_id || '_' || id || '.rvt'),
  -- 변환이 끝난 모델만 3D 보기에 띄움
  constraint models_active_ready check (not active or status = 'ready')
);

-- 현장마다 지금 띄우는 모델은 하나
create unique index if not exists models_one_active on public.models (site_id) where active;
create index if not exists models_site_created_idx on public.models (site_id, created_at desc);

-- 무료 등급 한도: 현장당 하루 3번 (한국 시간 0시부터, 실패 포함, data-model.md 16장)
create or replace function public.models_check_daily_limit() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_today int;
begin
  select count(*) into v_today
  from public.models
  where site_id = new.site_id
    and created_at >= (date_trunc('day', now() at time zone 'Asia/Seoul') at time zone 'Asia/Seoul');
  if v_today >= 3 then
    raise exception '무료 등급은 현장마다 모델을 하루 3번까지 올릴 수 있습니다'
      using errcode = 'P0001', hint = 'plan_limit';
  end if;
  return new;
end $$;

drop trigger if exists models_check_daily_limit on public.models;
create trigger models_check_daily_limit
  before insert on public.models
  for each row execute function public.models_check_daily_limit();

-- 새 모델을 띄우면 같은 현장의 이전 모델은 내린다 (active 하나만)
create or replace function public.models_switch_active() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update public.models set active = false
  where site_id = new.site_id and id <> new.id and active;
  return new;
end $$;

drop trigger if exists models_switch_active on public.models;
create trigger models_switch_active
  before update of active on public.models
  for each row when (new.active and not old.active)
  execute function public.models_switch_active();


-- ---------- 4. 현장 만들기 (C-03) ----------
-- 로그인한 누구나. 만든 사람이 관리자가 되고 기본 공종 목록이 함께 들어감
create or replace function public.create_site(p_code text, p_name text) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_code text := upper(btrim(coalesce(p_code, '')));
  v_name text := btrim(coalesce(p_name, ''));
  v_id   uuid;
begin
  if auth.uid() is null then
    raise exception '로그인이 필요합니다' using errcode = '42501';
  end if;
  if v_code !~ '^[A-Z0-9][A-Z0-9-]{1,19}$' then
    raise exception '현장 코드는 영문 대문자 · 숫자 · -(하이픈)로 2 ~ 20자입니다. Revit 프로젝트 번호와 같게 넣으세요'
      using errcode = '22023';
  end if;
  if v_name = '' then
    raise exception '공사명을 입력하세요' using errcode = '23502';
  end if;
  if (select count(*) from public.sites where created_by = auth.uid()) >= 3 then
    raise exception '무료 등급은 한 사람이 현장을 3개까지 만들 수 있습니다'
      using errcode = 'P0001', hint = 'plan_limit';
  end if;
  if exists (select 1 from public.sites where code = v_code) then
    raise exception '이미 쓰고 있는 현장 코드입니다 (%)', v_code using errcode = '23505';
  end if;

  insert into public.sites (code, name, created_by) values (v_code, v_name, auth.uid())
  returning id into v_id;

  insert into public.site_members (site_id, user_id, role) values (v_id, auth.uid(), 'admin');

  -- 기본 공종 목록 (seed/demo.sql 과 같은 목록)
  insert into public.work_types (site_id, name, sort_order)
  select v_id, w.name, w.ord
  from (values
    ('안전시설', 1), ('가설', 2), ('토공', 3), ('철근', 4), ('거푸집', 5), ('콘크리트', 6),
    ('조적', 7), ('방수', 8), ('창호', 9), ('마감', 10), ('설비', 11), ('전기', 12)
  ) as w(name, ord);

  return v_id;
exception
  when unique_violation then
    raise exception '이미 쓰고 있는 현장 코드입니다 (%)', v_code using errcode = '23505';
end $$;


-- ---------- 5. 초대 만들기 · 보기 · 받기 (A-03) ----------

-- 관리자: 이메일 · 역할로 초대 링크 만들기. 같은 이메일에 받지 않은 초대가 있으면 역할 · 만료일만 바꾸고 같은 링크
create or replace function public.invite_member(p_site_id uuid, p_email text, p_role text default 'member')
returns table (token text, expires_at timestamptz, renewed boolean)
language plpgsql security definer set search_path = public as $$
declare
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_inv   public.invitations;
begin
  if not public.is_site_admin(p_site_id) then
    raise exception '현장 관리자만 초대할 수 있습니다' using errcode = '42501';
  end if;
  if v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    raise exception '이메일 형식이 아닙니다' using errcode = '22023';
  end if;
  if p_role is null or p_role not in ('admin', 'member') then
    raise exception '역할은 admin(관리자) 또는 member(작성자)입니다' using errcode = '22023';
  end if;

  update public.invitations i
     set role = p_role, expires_at = now() + interval '7 days', created_by = auth.uid()
   where i.site_id = p_site_id and i.email = v_email and i.accepted_at is null
  returning * into v_inv;
  if found then
    return query select v_inv.token, v_inv.expires_at, true;
    return;
  end if;

  insert into public.invitations (site_id, email, role, created_by)
  values (p_site_id, v_email, p_role, auth.uid())
  returning * into v_inv;
  return query select v_inv.token, v_inv.expires_at, false;
end $$;

-- 링크를 연 사람에게 초대 내용 보여주기 (로그인 전에도). 링크 값을 아는 사람만 볼 수 있음
create or replace function public.get_invitation(p_token text)
returns table (site_code text, site_name text, email text, role text,
               expires_at timestamptz, accepted boolean, expired boolean)
language sql stable security definer set search_path = public as $$
  select s.code, s.name, i.email, i.role, i.expires_at,
         i.accepted_at is not null, i.expires_at < now()
  from public.invitations i
  join public.sites s on s.id = i.site_id
  where i.token = btrim(coalesce(p_token, ''));
$$;

-- 초대 받기: 링크와 로그인한 이메일이 둘 다 맞아야 구성원이 됨 (D-27)
create or replace function public.accept_invitation(p_token text) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_inv   public.invitations;
  v_email text;
begin
  if auth.uid() is null then
    raise exception '로그인이 필요합니다' using errcode = '42501';
  end if;

  select * into v_inv from public.invitations
  where token = btrim(coalesce(p_token, ''))
  for update;
  if not found then
    raise exception '없는 초대 링크입니다. 링크를 다시 확인하세요' using errcode = 'P0002';
  end if;

  if v_inv.accepted_at is not null then
    if v_inv.accepted_by = auth.uid() then
      return v_inv.site_id;   -- 같은 사람이 링크를 다시 열면 그대로 통과
    end if;
    raise exception '이미 받은 초대입니다' using errcode = '42501';
  end if;
  if v_inv.expires_at < now() then
    raise exception '만료된 초대입니다. 관리자에게 다시 초대해 달라고 하세요' using errcode = '42501';
  end if;

  select lower(email) into v_email from auth.users where id = auth.uid();
  if v_email is distinct from v_inv.email then
    raise exception '이 초대는 % 로 보낸 것입니다. 그 이메일로 로그인하세요', v_inv.email using errcode = '42501';
  end if;

  insert into public.site_members (site_id, user_id, role)
  values (v_inv.site_id, auth.uid(), v_inv.role)
  on conflict (site_id, user_id) do update set role = excluded.role;

  update public.invitations set accepted_at = now(), accepted_by = auth.uid() where id = v_inv.id;
  return v_inv.site_id;
end $$;


-- ---------- 6. 접근 권한 (data-model.md 10장, D-26) ----------

alter table public.invitations enable row level security;
alter table public.models      enable row level security;

-- 보기도 그 현장 구성원만: 로그인 안 한 사람은 아무것도 못 읽음
revoke all on public.sites, public.buildings, public.spaces, public.photos, public.photo_list from anon;
grant select on public.sites, public.buildings, public.spaces, public.photos, public.photo_list to authenticated;

drop policy if exists sites_read on public.sites;
create policy sites_read on public.sites for select to authenticated
  using (public.is_site_member(id));

drop policy if exists buildings_read on public.buildings;
create policy buildings_read on public.buildings for select to authenticated
  using (public.is_site_member(site_id));

drop policy if exists spaces_read on public.spaces;
create policy spaces_read on public.spaces for select to authenticated
  using (public.is_site_member(site_id));

drop policy if exists photos_read on public.photos;
create policy photos_read on public.photos for select to authenticated
  using (public.is_site_member(site_id));

-- 관리자는 자기 현장 구성원의 이름을 볼 수 있음 (구성원 목록, A-03)
drop policy if exists profiles_read_site_admin on public.profiles;
create policy profiles_read_site_admin on public.profiles for select to authenticated
  using (exists (select 1 from public.site_members m
                 where m.user_id = profiles.user_id and public.is_site_admin(m.site_id)));

-- 초대: 만들기 · 받기는 함수로만. 관리자는 자기 현장 초대를 보고, 받지 않은 초대를 취소할 수 있음
revoke all on public.invitations from anon, authenticated;
grant select, delete on public.invitations to authenticated;

drop policy if exists invitations_read_admin on public.invitations;
create policy invitations_read_admin on public.invitations for select to authenticated
  using (public.is_site_admin(site_id));

drop policy if exists invitations_delete_admin on public.invitations;
create policy invitations_delete_admin on public.invitations for delete to authenticated
  using (public.is_site_admin(site_id) and accepted_at is null);

-- 3D 모델: 구성원은 읽기, 관리자는 추가 · 상태 갱신. 지우기는 아무도 못 함
revoke all on public.models from anon, authenticated;
grant select, insert on public.models to authenticated;
grant update (aps_urn, status, progress, error, active, spaces_registered_at) on public.models to authenticated;

drop policy if exists models_read_member on public.models;
create policy models_read_member on public.models for select to authenticated
  using (public.is_site_member(site_id));

drop policy if exists models_add_admin on public.models;
create policy models_add_admin on public.models for insert to authenticated
  with check (public.is_site_admin(site_id)
              and uploaded_by = auth.uid()
              and status = 'uploading'
              and not active);

drop policy if exists models_update_admin on public.models;
create policy models_update_admin on public.models for update to authenticated
  using (public.is_site_admin(site_id))
  with check (public.is_site_admin(site_id));

-- 사진 파일: 공개 주소로 열리는 것은 그대로 (D-26). 목록 보기는 자기 현장 폴더만
drop policy if exists photos_bucket_read on storage.objects;
create policy photos_bucket_read on storage.objects
  for select to authenticated
  using (bucket_id = 'photos'
         and (storage.foldername(name))[2] in (select id::text from public.my_site_ids() as id));

-- 함수 실행 권한
revoke execute on function public.new_invite_token()                 from public, anon, authenticated;
revoke execute on function public.models_check_daily_limit()         from public, anon, authenticated;
revoke execute on function public.models_switch_active()             from public, anon, authenticated;
revoke execute on function public.create_site(text, text)            from public, anon;
revoke execute on function public.invite_member(uuid, text, text)    from public, anon;
revoke execute on function public.accept_invitation(text)            from public, anon;
revoke execute on function public.get_invitation(text)               from public;
grant  execute on function public.create_site(text, text)            to authenticated;
grant  execute on function public.invite_member(uuid, text, text)    to authenticated;
grant  execute on function public.accept_invitation(text)            to authenticated;
grant  execute on function public.get_invitation(text)               to anon, authenticated;


-- REST API가 바뀐 테이블을 바로 인식하도록
notify pgrst, 'reload schema';

-- 확인: 이 결과가 Run 아래에 표시됩니다
select
  (select count(*) from information_schema.tables
     where table_schema = 'public' and table_name in ('invitations', 'models'))       as 새테이블_2,
  (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public'
       and p.proname in ('create_site', 'invite_member', 'get_invitation', 'accept_invitation')) as 새함수_4,
  not has_table_privilege('anon', 'public.sites', 'select')
    and not has_table_privilege('anon', 'public.spaces', 'select')
    and not has_table_privilege('anon', 'public.photos', 'select')
    and not has_table_privilege('anon', 'public.photo_list', 'select')              as 로그인안하면못읽음_true,
  (select count(*) from pg_policies
     where policyname in ('sites_read', 'buildings_read', 'spaces_read', 'photos_read',
                          'profiles_read_site_admin', 'invitations_read_admin', 'invitations_delete_admin',
                          'models_read_member', 'models_add_admin', 'models_update_admin',
                          'photos_bucket_read')
       and not ('anon' = any(roles)))                                                  as 정책수_11이면정상;
