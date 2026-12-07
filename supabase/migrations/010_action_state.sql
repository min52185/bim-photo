-- ============================================================
-- 010_action_state.sql — 사진을 올릴 때 조치 상태(일반 · 조치 필요 · 조치 완료)를 고른다 (결정 D-50)
-- 기준 문서: docs/data-model.md 2장 photos, 12장, 17장
--
-- 실행: Supabase 대시보드 → SQL Editor 에 붙여넣고 Run. 여러 번 실행해도 안전합니다
--
-- ⚠ 먼저 009_facility_category.sql 까지 적용돼 있어야 합니다
-- ⚠ 웹을 올리기 전에 먼저 실행하세요. SQL만 먼저 실행하면 예전 웹은 그대로 동작합니다
--   (예전 웹이 올리는 사진은 일반으로 저장되고, 긴급 사진은 조치 필요로 저장됩니다)
--
-- 하는 일
--   1. photos 에 action_state 칸: none 일반 (기본) / needed 조치 필요 / done 조치 완료
--      기존 사진은 status 를 따라간다 — open(조치 전) → needed, resolved(조치 완료) → done
--   2. 긴급 사진은 일반일 수 없다. 조치 완료가 되면 초록으로 보인다 (색은 화면이 정한다)
--   3. 새 사진의 status · resolved_at · resolved_by 는 action_state 에서 서버가 채운다
--      (조치 완료로 올린 사진은 올린 사람 · 올린 시각이 조치 완료 처리자 · 시각)
--   4. 감리 회원은 일반 · 조치 필요만 올린다. 조치 완료는 감리를 뺀 구성원이 한다 (D-42)
--   5. set_photo_status 는 이름 그대로 action_state 로 일한다 (needed ↔ done). 일반 사진에는 쓸 수 없다
--   6. 새 함수 set_photo_action_state — 일반 · 조치 필요 · 조치 완료를 직접 바꾼다
--   7. photo_list 뷰에 action_state
-- ============================================================


do $$
begin
  if not exists (select 1 from information_schema.columns
                 where table_schema = 'public' and table_name = 'photos' and column_name = 'is_facility') then
    raise exception '먼저 009_facility_category.sql 을 실행하세요';
  end if;
end $$;


-- ---------- 1. 칸 · 규칙 ----------
-- 칸을 처음 만들 때만 기존 사진을 status 에서 옮긴다. 다시 실행해도 값이 덮어써지지 않는다
do $$
begin
  if not exists (select 1 from information_schema.columns
                 where table_schema = 'public' and table_name = 'photos' and column_name = 'action_state') then
    alter table public.photos add column action_state text not null default 'none';
    update public.photos set action_state = case when status = 'resolved' then 'done' else 'needed' end;
  end if;
end $$;

alter table public.photos drop constraint if exists photos_action_state_check;
alter table public.photos
  add constraint photos_action_state_check check (action_state in ('none', 'needed', 'done'));

-- 긴급 사진은 일반일 수 없다 (조치 필요, 조치되면 조치 완료)
alter table public.photos drop constraint if exists photos_urgent_state_rule;
alter table public.photos
  add constraint photos_urgent_state_rule check (not is_urgent or action_state <> 'none');


-- ---------- 2. 새 사진: 서버가 채우는 값 ----------
-- 004와 같고, 긴급이면 조치 필요로 올리고 status · 조치 완료 처리자를 action_state 에서 채운다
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

  if new.is_urgent and new.action_state = 'none' then
    new.action_state := 'needed';
  end if;
  if new.action_state = 'done' then
    new.status      := 'resolved';
    new.resolved_at := now();
    new.resolved_by := new.uploader_id;
  else
    new.status      := 'open';
    new.resolved_at := null;
    new.resolved_by := null;
  end if;

  new.edited_at     := null;
  new.canceled_at   := null;
  new.canceled_by   := null;
  new.cancel_reason := null;
  return new;
end $$;


-- ---------- 3. 사진 올리기 권한 ----------
-- 009와 같고, status 는 action_state 와 맞아야 하며 감리 회원은 조치 완료로 올릴 수 없다
drop policy if exists photos_add_member on public.photos;
create policy photos_add_member on public.photos for insert to authenticated
  with check (public.is_site_member(site_id)
              and uploader_id = auth.uid()
              and status = (case when action_state = 'done' then 'resolved' else 'open' end)
              and (not public.is_site_supervisor(site_id)
                   or (is_supervision and not is_construction and not is_safety and not is_quality
                       and not is_facility and not is_urgent and action_state <> 'done')));


-- ---------- 4. 조치 상태 바꾸기 ----------

-- 안쪽 함수: 검사는 부르는 함수가 끝낸다. 웹에서는 부를 수 없다
create or replace function public.apply_action_state(p_photo_id uuid, p_state text) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_old public.photos;
begin
  select * into v_old from public.photos where id = p_photo_id;

  update public.photos
     set action_state = p_state,
         status       = case when p_state = 'done' then 'resolved' else 'open' end,
         resolved_at  = case when p_state = 'done' then now() end,
         resolved_by  = case when p_state = 'done' then auth.uid() end
   where id = p_photo_id;

  insert into public.photo_edits (photo_id, site_id, action, editor_id, editor_name, before, after)
  values (p_photo_id, v_old.site_id,
          case when p_state = 'done' then 'resolve' when v_old.action_state = 'done' then 'reopen' else 'edit' end,
          auth.uid(), public.my_name(),
          jsonb_build_object('action_state', v_old.action_state), jsonb_build_object('action_state', p_state));
end $$;

-- 조치 완료 · 되돌리기 (감리를 뺀 구성원, A-05). 006과 같은 이름 · 인자. needed ↔ done 만 바꾼다
create or replace function public.set_photo_status(p_photo_id uuid, p_status text) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_old public.photos := public.photo_for_me(p_photo_id);
begin
  if public.is_site_supervisor(v_old.site_id) then
    raise exception '감리 회원은 조치 상태를 바꿀 수 없습니다' using errcode = '42501';
  end if;
  if p_status is null or p_status not in ('open', 'resolved') then
    raise exception '상태는 open(조치 필요) 또는 resolved(조치 완료)입니다' using errcode = '22023';
  end if;
  if v_old.canceled_at is not null then
    raise exception '취소한 사진은 바꿀 수 없습니다' using errcode = '22023';
  end if;
  if v_old.action_state = 'none' then
    raise exception '일반 사진은 조치 완료로 바꿀 수 없습니다. 먼저 조치 필요로 바꾸세요' using errcode = '22023';
  end if;
  if (p_status = 'resolved') = (v_old.action_state = 'done') then
    return;
  end if;

  perform public.apply_action_state(p_photo_id, case when p_status = 'resolved' then 'done' else 'needed' end);
end $$;

-- 일반 · 조치 필요 · 조치 완료를 직접 바꾼다 (감리를 뺀 구성원).
-- 일반 ↔ 다른 상태는 사진의 성격을 바꾸는 일이라 올린 사람과 현장 관리자만 한다
create or replace function public.set_photo_action_state(p_photo_id uuid, p_state text) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_old public.photos := public.photo_for_me(p_photo_id);
begin
  if public.is_site_supervisor(v_old.site_id) then
    raise exception '감리 회원은 조치 상태를 바꿀 수 없습니다' using errcode = '42501';
  end if;
  if p_state is null or p_state not in ('none', 'needed', 'done') then
    raise exception '조치 상태는 none(일반) · needed(조치 필요) · done(조치 완료)입니다' using errcode = '22023';
  end if;
  if v_old.canceled_at is not null then
    raise exception '취소한 사진은 바꿀 수 없습니다' using errcode = '22023';
  end if;
  if v_old.action_state = p_state then
    return;
  end if;
  if (v_old.action_state = 'none' or p_state = 'none')
     and v_old.uploader_id <> auth.uid() and not public.is_site_admin(v_old.site_id) then
    raise exception '일반 사진으로 바꾸거나 일반 사진을 바꾸는 것은 올린 사람이나 현장 관리자만 할 수 있습니다' using errcode = '42501';
  end if;
  if p_state = 'none' and v_old.is_urgent then
    raise exception '긴급 사진은 일반으로 바꿀 수 없습니다' using errcode = '22023';
  end if;

  perform public.apply_action_state(p_photo_id, p_state);
end $$;


-- ---------- 5. 열람용 뷰: action_state (새 칸은 끝에) ----------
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
                 from public.photo_acks a where a.photo_id = p.id), '{}') as acked_by,
       p.work_tech,
       p.work_detail,
       p.is_facility,
       p.action_state
from public.photos p
join public.spaces    sp on sp.id = p.space_id
join public.buildings b  on b.id  = sp.building_id
join public.sites     s  on s.id  = p.site_id
where p.canceled_at is null;


-- ---------- 6. 권한 ----------
revoke all on public.photo_list from anon;
grant select on public.photo_list to authenticated;

revoke execute on function public.apply_action_state(uuid, text)     from public, anon, authenticated;
revoke execute on function public.set_photo_status(uuid, text)       from public, anon;
revoke execute on function public.set_photo_action_state(uuid, text) from public, anon;
grant  execute on function public.set_photo_status(uuid, text)       to authenticated;
grant  execute on function public.set_photo_action_state(uuid, text) to authenticated;


-- REST API가 바뀐 테이블을 바로 인식하도록
notify pgrst, 'reload schema';

-- 확인: 이 결과가 Run 아래에 표시됩니다. 모두 true 면 정상
select
  exists (select 1 from information_schema.columns
          where table_schema = 'public' and table_name = 'photos' and column_name = 'action_state')   as 칸_있음,
  exists (select 1 from information_schema.columns
          where table_schema = 'public' and table_name = 'photo_list' and column_name = 'action_state') as 뷰에_있음,
  (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname in ('apply_action_state', 'set_photo_status', 'set_photo_action_state')) = 3       as 함수_3,
  not exists (select 1 from public.photos where is_urgent and action_state = 'none')                   as 긴급_일반_없음;
