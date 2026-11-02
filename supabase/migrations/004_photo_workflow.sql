-- ============================================================
-- 004_photo_workflow.sql — 감리 · 사진 고치기 · 취소 · 조치 완료 · 긴급 알림 (결정 D-35, D-36, D-38)
-- 기준 문서: docs/data-model.md 2 · 3 · 5 · 10 · 17 · 18장
--
-- 실행: Supabase 대시보드 → SQL Editor 에 붙여넣고 Run. 여러 번 실행해도 안전합니다
--
-- ⚠ 먼저 003_service.sql 이 적용돼 있어야 합니다
-- ⚠ 지금 배포된 웹은 이 파일을 적용해도 그대로 동작합니다. 웹을 올리기 전에 먼저 실행하세요
-- ============================================================


do $$
begin
  if to_regclass('public.models') is null then
    raise exception '먼저 003_service.sql 을 실행하세요';
  end if;
end $$;


-- ---------- 1. 역할과 팀 (D-35, D-38) ----------

alter table public.site_members drop constraint if exists site_members_role_check;
alter table public.site_members
  add constraint site_members_role_check check (role in ('admin', 'member', 'supervisor'));

alter table public.invitations drop constraint if exists invitations_role_check;
alter table public.invitations
  add constraint invitations_role_check check (role in ('admin', 'member', 'supervisor'));

-- 긴급 알림을 받는 팀. 관리자가 정한다
alter table public.site_members
  add column if not exists teams text[] not null default '{}';

alter table public.site_members drop constraint if exists site_members_teams_rule;
alter table public.site_members
  add constraint site_members_teams_rule
  check (teams <@ array['시공', '안전', '품질']::text[]);

create or replace function public.is_site_supervisor(p_site uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.site_members
                 where site_id = p_site and user_id = auth.uid() and role = 'supervisor');
$$;

-- 초대 역할에 감리를 넣는다. 나머지는 003과 같다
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
  if p_role is null or p_role not in ('admin', 'member', 'supervisor') then
    raise exception '역할은 admin(관리자) · member(작성자) · supervisor(감리)입니다' using errcode = '22023';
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

-- 관리자: 구성원의 팀 정하기
create or replace function public.set_member_teams(p_site_id uuid, p_user_id uuid, p_teams text[]) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_role text;
begin
  if not public.is_site_admin(p_site_id) then
    raise exception '현장 관리자만 팀을 정할 수 있습니다' using errcode = '42501';
  end if;
  select role into v_role from public.site_members where site_id = p_site_id and user_id = p_user_id;
  if v_role is null then
    raise exception '그 현장의 구성원이 아닙니다' using errcode = 'P0002';
  end if;
  if v_role = 'supervisor' then
    raise exception '감리 회원은 팀에 넣을 수 없습니다' using errcode = '22023';
  end if;
  if not coalesce(p_teams, '{}') <@ array['시공', '안전', '품질']::text[] then
    raise exception '팀은 시공 · 안전 · 품질 중에서 고릅니다' using errcode = '22023';
  end if;
  update public.site_members set teams = coalesce(p_teams, '{}')
  where site_id = p_site_id and user_id = p_user_id;
end $$;


-- ---------- 2. 사진: 감리 분류 · 긴급 · 고친 시각 · 취소 ----------

-- category_key 는 계산 칸이라 식을 바꾸려면 다시 만들어야 한다. 읽는 뷰를 먼저 내린다 (뒤에서 다시 만듦)
do $$
begin
  if not exists (select 1 from information_schema.columns
                 where table_schema = 'public' and table_name = 'photos' and column_name = 'is_supervision') then
    drop view if exists public.photo_list;
    alter table public.photos drop constraint photos_category_required;
    alter table public.photos drop column category_key;
    alter table public.photos
      add column is_supervision boolean not null default false,
      -- 분류 조합 이름. 항상 시공 → 안전 → 품질 → 감리 순서 (D-18, D-35)
      add column category_key text generated always as (
        rtrim(
          (case when is_construction then '시공,' else '' end)
          || (case when is_safety then '안전,' else '' end)
          || (case when is_quality then '품질,' else '' end)
          || (case when is_supervision then '감리,' else '' end),
          ',')
      ) stored;
    alter table public.photos
      add constraint photos_category_required check (is_construction or is_safety or is_quality or is_supervision);
  end if;
end $$;

alter table public.photos
  add column if not exists is_urgent     boolean not null default false,
  add column if not exists edited_at     timestamptz,
  add column if not exists canceled_at   timestamptz,
  add column if not exists canceled_by   uuid,
  add column if not exists cancel_reason text;

-- 긴급은 받을 팀이 있는 분류에만
alter table public.photos drop constraint if exists photos_urgent_rule;
alter table public.photos
  add constraint photos_urgent_rule check (not is_urgent or is_construction or is_safety or is_quality);

-- 고친 사진은 보드판을 다시 그려 새 파일로 저장한다 {종류}/{site_id}/{id}-{8자}.jpg (data-model.md 3장)
alter table public.photos drop constraint if exists photos_display_path_rule;
alter table public.photos
  add constraint photos_display_path_rule
  check (display_path ~ ('^display/' || site_id || '/' || id || '(-[0-9a-f]{8})?\.jpg$'));

alter table public.photos drop constraint if exists photos_thumb_path_rule;
alter table public.photos
  add constraint photos_thumb_path_rule
  check (thumb_path ~ ('^thumb/' || site_id || '/' || id || '(-[0-9a-f]{8})?\.jpg$'));

-- 새 사진에는 고친 시각 · 취소 값을 받지 않는다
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

  new.uploader_name  := v_name;
  new.uploaded_at    := now();
  new.status         := 'open';
  new.resolved_at    := null;
  new.resolved_by    := null;
  new.edited_at      := null;
  new.canceled_at    := null;
  new.canceled_by    := null;
  new.cancel_reason  := null;
  return new;
end $$;


-- ---------- 3. 새 테이블 ----------

-- 사진을 고친 이력. 서버 함수만 쓴다 (D-36)
create table if not exists public.photo_edits (
  id           uuid primary key default gen_random_uuid(),
  photo_id     uuid not null references public.photos (id),
  site_id      uuid not null references public.sites (id),
  action       text not null check (action in ('edit', 'cancel', 'resolve', 'reopen')),
  editor_id    uuid not null,
  editor_name  text not null,
  before       jsonb,
  after        jsonb,
  reason       text,
  created_at   timestamptz not null default now()
);
create index if not exists photo_edits_photo_idx on public.photo_edits (photo_id, created_at desc);

-- 긴급 사진을 확인한 사람 (D-38)
create table if not exists public.photo_acks (
  photo_id   uuid not null references public.photos (id),
  user_id    uuid not null,
  user_name  text not null,
  acked_at   timestamptz not null default now(),
  primary key (photo_id, user_id)
);

-- 사진 한 장에 긴급 알림은 한 번만 (D-38)
create table if not exists public.urgent_alerts (
  photo_id   uuid primary key references public.photos (id),
  sent_by    uuid not null,
  people     int not null default 0,
  delivered  int not null default 0,
  sent_at    timestamptz not null default now()
);

-- 브라우저 알림 구독. 브라우저마다 하나 (D-38)
create table if not exists public.push_subscriptions (
  endpoint    text primary key check (endpoint ~ '^https://'),
  user_id     uuid not null references auth.users (id) on delete cascade,
  p256dh      text not null,
  auth        text not null,
  created_at  timestamptz not null default now()
);
create index if not exists push_subscriptions_user_idx on public.push_subscriptions (user_id);


-- ---------- 4. 열람용 뷰: 취소한 사진은 빠진다 (D-36) ----------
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
       p.thumb_path,
       p.is_supervision,
       p.is_urgent,
       p.uploader_id,
       p.edited_at,
       coalesce((select array_agg(a.user_name order by a.acked_at)
                 from public.photo_acks a where a.photo_id = p.id), '{}') as acked_by
from public.photos p
join public.spaces    sp on sp.id = p.space_id
join public.buildings b  on b.id  = sp.building_id
join public.sites     s  on s.id  = p.site_id
where p.canceled_at is null;


-- ---------- 5. 사진 고치기 · 취소 · 조치 완료 (D-36) ----------
-- photos 에 직접 수정 권한은 여전히 없다. 시각 · 공간 · 작성자 · 원본은 이 함수들이 받지 않는다

-- 볼 수 있는 사진만 돌려준다. 감리 회원에게 다른 사진은 없는 것과 같다
create or replace function public.photo_for_me(p_photo_id uuid) returns public.photos
language plpgsql stable security definer set search_path = public as $$
declare
  v_photo public.photos;
begin
  if auth.uid() is null then
    raise exception '로그인이 필요합니다' using errcode = '42501';
  end if;
  select * into v_photo from public.photos where id = p_photo_id;
  if not found
     or not public.is_site_member(v_photo.site_id)
     or (public.is_site_supervisor(v_photo.site_id) and not v_photo.is_supervision) then
    raise exception '사진을 찾을 수 없습니다' using errcode = 'P0002';
  end if;
  return v_photo;
end $$;

create or replace function public.my_name() returns text
language sql stable security definer set search_path = public as $$
  select display_name from public.profiles where user_id = auth.uid();
$$;

-- 분류 · 공종 · 메모 고치기. 보드판을 다시 그린 새 파일 경로도 함께 받는다 (올린 사람 · 현장 관리자)
create or replace function public.edit_photo(
  p_photo_id uuid,
  p_is_construction boolean,
  p_is_safety boolean,
  p_is_quality boolean,
  p_is_supervision boolean,
  p_work_type text,
  p_note text,
  p_display_path text,
  p_thumb_path text
) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_old  public.photos := public.photo_for_me(p_photo_id);
  v_new  public.photos;
  v_work text := btrim(coalesce(p_work_type, ''));
  v_note text := nullif(btrim(coalesce(p_note, '')), '');
begin
  if v_old.uploader_id <> auth.uid() and not public.is_site_admin(v_old.site_id) then
    raise exception '올린 사람이나 현장 관리자만 고칠 수 있습니다' using errcode = '42501';
  end if;
  if v_old.canceled_at is not null then
    raise exception '취소한 사진은 고칠 수 없습니다' using errcode = '22023';
  end if;
  if not (p_is_construction or p_is_safety or p_is_quality or p_is_supervision) then
    raise exception '분류를 하나 이상 고르세요' using errcode = '22023';
  end if;
  if v_work = '' then
    raise exception '공종을 고르세요' using errcode = '22023';
  end if;
  if public.is_site_supervisor(v_old.site_id)
     and (p_is_construction or p_is_safety or p_is_quality or not p_is_supervision) then
    raise exception '감리 회원은 감리 분류만 쓸 수 있습니다' using errcode = '42501';
  end if;
  if v_old.is_urgent and not (p_is_construction or p_is_safety or p_is_quality) then
    raise exception '긴급 사진은 시공 · 안전 · 품질 중 하나가 있어야 합니다' using errcode = '22023';
  end if;

  update public.photos
     set is_construction = p_is_construction,
         is_safety       = p_is_safety,
         is_quality      = p_is_quality,
         is_supervision  = p_is_supervision,
         work_type       = v_work,
         note            = v_note,
         display_path    = p_display_path,
         thumb_path      = p_thumb_path,
         edited_at       = now()
   where id = p_photo_id
  returning * into v_new;

  insert into public.photo_edits (photo_id, site_id, action, editor_id, editor_name, before, after)
  values (p_photo_id, v_old.site_id, 'edit', auth.uid(), public.my_name(),
          jsonb_build_object('category', v_old.category_key, 'work_type', v_old.work_type, 'note', v_old.note,
                             'display_path', v_old.display_path, 'thumb_path', v_old.thumb_path),
          jsonb_build_object('category', v_new.category_key, 'work_type', v_new.work_type, 'note', v_new.note,
                             'display_path', v_new.display_path, 'thumb_path', v_new.thumb_path));
end $$;

-- 취소: 목록에서 빠지고 기록과 파일은 남는다. 사유 필수 (올린 사람 · 현장 관리자)
create or replace function public.cancel_photo(p_photo_id uuid, p_reason text) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_old    public.photos := public.photo_for_me(p_photo_id);
  v_reason text := btrim(coalesce(p_reason, ''));
begin
  if v_old.uploader_id <> auth.uid() and not public.is_site_admin(v_old.site_id) then
    raise exception '올린 사람이나 현장 관리자만 취소할 수 있습니다' using errcode = '42501';
  end if;
  if v_old.canceled_at is not null then
    raise exception '이미 취소한 사진입니다' using errcode = '22023';
  end if;
  if v_reason = '' then
    raise exception '취소 사유를 적으세요' using errcode = '22023';
  end if;

  update public.photos
     set canceled_at = now(), canceled_by = auth.uid(), cancel_reason = v_reason
   where id = p_photo_id;

  insert into public.photo_edits (photo_id, site_id, action, editor_id, editor_name, reason)
  values (p_photo_id, v_old.site_id, 'cancel', auth.uid(), public.my_name(), v_reason);
end $$;

-- 조치 완료 · 되돌리기 (현장 관리자, A-05)
create or replace function public.set_photo_status(p_photo_id uuid, p_status text) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_old public.photos := public.photo_for_me(p_photo_id);
begin
  if not public.is_site_admin(v_old.site_id) then
    raise exception '현장 관리자만 바꿀 수 있습니다' using errcode = '42501';
  end if;
  if p_status is null or p_status not in ('open', 'resolved') then
    raise exception '상태는 open(조치 전) 또는 resolved(조치 완료)입니다' using errcode = '22023';
  end if;
  if v_old.canceled_at is not null then
    raise exception '취소한 사진은 바꿀 수 없습니다' using errcode = '22023';
  end if;
  if v_old.status = p_status then
    return;
  end if;

  update public.photos
     set status      = p_status,
         resolved_at = case when p_status = 'resolved' then now() end,
         resolved_by = case when p_status = 'resolved' then auth.uid() end
   where id = p_photo_id;

  insert into public.photo_edits (photo_id, site_id, action, editor_id, editor_name, before, after)
  values (p_photo_id, v_old.site_id, case when p_status = 'resolved' then 'resolve' else 'reopen' end,
          auth.uid(), public.my_name(),
          jsonb_build_object('status', v_old.status), jsonb_build_object('status', p_status));
end $$;


-- ---------- 6. 긴급 알림 (D-38) ----------

-- 이 브라우저의 구독 저장. 같은 브라우저로 다른 사람이 켜면 그 사람의 구독으로 바뀐다
create or replace function public.save_push_subscription(p_endpoint text, p_p256dh text, p_auth text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then
    raise exception '로그인이 필요합니다' using errcode = '42501';
  end if;
  insert into public.push_subscriptions (endpoint, user_id, p256dh, auth)
  values (p_endpoint, auth.uid(), p_p256dh, p_auth)
  on conflict (endpoint) do update
    set user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth;
end $$;

-- 올린 사람이 자기 긴급 사진의 받는 사람을 받는다. 사진 한 장에 한 번만 (사이트 서버가 부름)
-- 구독이 없는 사람도 endpoint 가 빈 줄로 나온다 — "n명 중 m명"을 세기 위해서
create or replace function public.urgent_recipients(p_photo_id uuid)
returns table (user_id uuid, endpoint text, p256dh text, auth text)
language plpgsql security definer set search_path = public as $$
declare
  v_photo public.photos := public.photo_for_me(p_photo_id);
  v_cats  text[];
begin
  if v_photo.uploader_id <> auth.uid() then
    raise exception '올린 사람만 알림을 보낼 수 있습니다' using errcode = '42501';
  end if;
  if not v_photo.is_urgent then
    raise exception '긴급 사진이 아닙니다' using errcode = '22023';
  end if;
  if v_photo.canceled_at is not null then
    raise exception '취소한 사진입니다' using errcode = '22023';
  end if;

  insert into public.urgent_alerts (photo_id, sent_by) values (p_photo_id, auth.uid())
  on conflict (photo_id) do nothing;
  if not found then
    raise exception '이미 알림을 보낸 사진입니다' using errcode = '23505';
  end if;

  v_cats := array_remove(array[
    case when v_photo.is_construction then '시공' end,
    case when v_photo.is_safety then '안전' end,
    case when v_photo.is_quality then '품질' end
  ], null);

  return query
    select m.user_id, ps.endpoint, ps.p256dh, ps.auth
    from public.site_members m
    left join public.push_subscriptions ps on ps.user_id = m.user_id
    where m.site_id = v_photo.site_id
      and m.user_id <> auth.uid()
      and m.role <> 'supervisor'
      and (m.role = 'admin' or m.teams && v_cats);
end $$;

-- 보낸 결과를 남기고, 브라우저에서 사라진 구독을 지운다
create or replace function public.record_urgent_alert(p_photo_id uuid, p_people int, p_delivered int, p_gone text[])
returns void
language plpgsql security definer set search_path = public as $$
begin
  update public.urgent_alerts
     set people = p_people, delivered = p_delivered
   where photo_id = p_photo_id and sent_by = auth.uid();
  if not found then
    raise exception '알림을 보낸 사람만 기록할 수 있습니다' using errcode = '42501';
  end if;
  delete from public.push_subscriptions where endpoint = any(coalesce(p_gone, '{}'));
end $$;

-- 긴급 사진을 확인했다고 남긴다
create or replace function public.ack_photo(p_photo_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_photo public.photos := public.photo_for_me(p_photo_id);
begin
  if not v_photo.is_urgent then
    raise exception '긴급 사진이 아닙니다' using errcode = '22023';
  end if;
  insert into public.photo_acks (photo_id, user_id, user_name)
  values (p_photo_id, auth.uid(), public.my_name())
  on conflict (photo_id, user_id) do nothing;
end $$;

-- 관리자: 구성원 중 알림을 켠 사람. 구독 주소는 보여주지 않는다
create or replace function public.members_with_push(p_site_id uuid) returns setof uuid
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_site_admin(p_site_id) then
    raise exception '현장 관리자만 볼 수 있습니다' using errcode = '42501';
  end if;
  return query
    select distinct m.user_id
    from public.site_members m
    join public.push_subscriptions ps on ps.user_id = m.user_id
    where m.site_id = p_site_id;
end $$;


-- ---------- 7. 접근 권한 (data-model.md 10장) ----------

alter table public.photo_edits        enable row level security;
alter table public.photo_acks         enable row level security;
alter table public.urgent_alerts      enable row level security;
alter table public.push_subscriptions enable row level security;

revoke all on public.photo_edits, public.photo_acks, public.urgent_alerts, public.push_subscriptions, public.photo_list
  from anon, authenticated;
grant select on public.photo_list, public.photo_edits, public.photo_acks, public.urgent_alerts to authenticated;
grant select, delete on public.push_subscriptions to authenticated;

-- 감리 회원은 감리 분류 사진만 읽는다. 뷰 · 3D 보기 · 패널에 모두 적용된다
drop policy if exists photos_read on public.photos;
create policy photos_read on public.photos for select to authenticated
  using (public.is_site_member(site_id)
         and (is_supervision or not public.is_site_supervisor(site_id)));

-- 감리 회원은 감리 분류만 올린다. 긴급은 쓰지 않는다
drop policy if exists photos_add_member on public.photos;
create policy photos_add_member on public.photos for insert to authenticated
  with check (public.is_site_member(site_id)
              and uploader_id = auth.uid()
              and status = 'open'
              and (not public.is_site_supervisor(site_id)
                   or (is_supervision and not is_construction and not is_safety and not is_quality and not is_urgent)));

-- 이력 · 확인 · 알림 기록은 그 사진을 볼 수 있는 사람만 (photos 의 읽기 권한을 그대로 따른다)
drop policy if exists photo_edits_read on public.photo_edits;
create policy photo_edits_read on public.photo_edits for select to authenticated
  using (exists (select 1 from public.photos p where p.id = photo_id));

drop policy if exists photo_acks_read on public.photo_acks;
create policy photo_acks_read on public.photo_acks for select to authenticated
  using (exists (select 1 from public.photos p where p.id = photo_id));

drop policy if exists urgent_alerts_read on public.urgent_alerts;
create policy urgent_alerts_read on public.urgent_alerts for select to authenticated
  using (exists (select 1 from public.photos p where p.id = photo_id));

-- 알림 구독은 자기 것만
drop policy if exists push_read_own on public.push_subscriptions;
create policy push_read_own on public.push_subscriptions for select to authenticated
  using (user_id = auth.uid());

drop policy if exists push_delete_own on public.push_subscriptions;
create policy push_delete_own on public.push_subscriptions for delete to authenticated
  using (user_id = auth.uid());

-- 함수 실행 권한
revoke execute on function public.photo_for_me(uuid)                    from public, anon, authenticated;
revoke execute on function public.my_name()                             from public, anon, authenticated;
revoke execute on function public.is_site_supervisor(uuid)              from public, anon;
revoke execute on function public.set_member_teams(uuid, uuid, text[])  from public, anon;
revoke execute on function public.edit_photo(uuid, boolean, boolean, boolean, boolean, text, text, text, text) from public, anon;
revoke execute on function public.cancel_photo(uuid, text)              from public, anon;
revoke execute on function public.set_photo_status(uuid, text)          from public, anon;
revoke execute on function public.save_push_subscription(text, text, text) from public, anon;
revoke execute on function public.urgent_recipients(uuid)               from public, anon;
revoke execute on function public.record_urgent_alert(uuid, int, int, text[]) from public, anon;
revoke execute on function public.ack_photo(uuid)                       from public, anon;
revoke execute on function public.members_with_push(uuid)               from public, anon;

grant execute on function public.is_site_supervisor(uuid)              to authenticated;
grant execute on function public.set_member_teams(uuid, uuid, text[])  to authenticated;
grant execute on function public.edit_photo(uuid, boolean, boolean, boolean, boolean, text, text, text, text) to authenticated;
grant execute on function public.cancel_photo(uuid, text)              to authenticated;
grant execute on function public.set_photo_status(uuid, text)          to authenticated;
grant execute on function public.save_push_subscription(text, text, text) to authenticated;
grant execute on function public.urgent_recipients(uuid)               to authenticated;
grant execute on function public.record_urgent_alert(uuid, int, int, text[]) to authenticated;
grant execute on function public.ack_photo(uuid)                       to authenticated;
grant execute on function public.members_with_push(uuid)               to authenticated;


-- REST API가 바뀐 테이블을 바로 인식하도록
notify pgrst, 'reload schema';

-- 확인: 이 결과가 Run 아래에 표시됩니다
select
  (select count(*) from information_schema.tables
     where table_schema = 'public'
       and table_name in ('photo_edits', 'photo_acks', 'urgent_alerts', 'push_subscriptions')) as 새테이블_4,
  (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public'
       and p.proname in ('is_site_supervisor', 'set_member_teams', 'edit_photo', 'cancel_photo',
                         'set_photo_status', 'save_push_subscription', 'urgent_recipients',
                         'record_urgent_alert', 'ack_photo', 'members_with_push'))             as 새함수_10,
  (select count(*) from information_schema.columns
     where table_schema = 'public' and table_name = 'photos'
       and column_name in ('is_supervision', 'is_urgent', 'edited_at', 'canceled_at'))         as 새칸_4,
  (select count(*) from pg_policies
     where policyname in ('photos_read', 'photos_add_member', 'photo_edits_read', 'photo_acks_read',
                          'urgent_alerts_read', 'push_read_own', 'push_delete_own'))           as 정책수_7이면정상;
