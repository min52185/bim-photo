-- ============================================================
-- 009_facility_category.sql — 문제 분류에 "설비"를 더한다 (결정 D-49)
-- 기준 문서: docs/data-model.md 2장 photos · site_members, 5장 문제 분류, 10장, 17 · 18장
--
-- 실행: Supabase 대시보드 → SQL Editor 에 붙여넣고 Run. 여러 번 실행해도 안전합니다
--
-- ⚠ 먼저 008_work_type_levels.sql 까지 적용돼 있어야 합니다
-- ⚠ 지금 배포된 웹은 이 파일을 적용해도 그대로 동작합니다(설비 칸만 안 보임). 웹을 올리기 전에 먼저 실행하세요
--
-- 하는 일
--   1. photos 에 is_facility(설비) 칸. 분류 조합 이름 순서는 시공 → 안전 → 품질 → 설비 → 감리
--   2. 분류 최소 1개 · 긴급 규칙에 설비를 넣는다. 설비도 긴급을 받는 팀이다
--   3. 팀(site_members.teams)에 설비팀. 긴급 사진이 설비면 설비팀이 받는다
--   4. 감리 회원은 여전히 감리 분류만 (설비 불가)
--   5. photo_list 뷰 · edit_photo 함수에 설비 칸
-- ============================================================


do $$
begin
  if not exists (select 1 from information_schema.columns
                 where table_schema = 'public' and table_name = 'photos' and column_name = 'work_tech') then
    raise exception '먼저 008_work_type_levels.sql 을 실행하세요';
  end if;
end $$;


-- ---------- 1. 사진: 설비 칸과 분류 조합 이름 ----------
-- category_key 는 계산 칸이라 식을 바꾸려면 다시 만들어야 한다. 읽는 뷰를 먼저 내린다 (5에서 다시 만듦)
do $$
begin
  if not exists (select 1 from information_schema.columns
                 where table_schema = 'public' and table_name = 'photos' and column_name = 'is_facility') then
    drop view if exists public.photo_list;
    alter table public.photos drop constraint photos_category_required;
    alter table public.photos drop column category_key;
    alter table public.photos
      add column is_facility boolean not null default false,
      -- 분류 조합 이름. 항상 시공 → 안전 → 품질 → 설비 → 감리 순서 (D-18, D-35, D-49)
      add column category_key text generated always as (
        rtrim(
          (case when is_construction then '시공,' else '' end)
          || (case when is_safety then '안전,' else '' end)
          || (case when is_quality then '품질,' else '' end)
          || (case when is_facility then '설비,' else '' end)
          || (case when is_supervision then '감리,' else '' end),
          ',')
      ) stored;
    alter table public.photos
      add constraint photos_category_required
      check (is_construction or is_safety or is_quality or is_facility or is_supervision);
  end if;
end $$;

-- 긴급은 받을 팀이 있는 분류에만 (설비팀 포함)
alter table public.photos drop constraint if exists photos_urgent_rule;
alter table public.photos
  add constraint photos_urgent_rule
  check (not is_urgent or is_construction or is_safety or is_quality or is_facility);


-- ---------- 2. 팀: 설비팀 ----------
alter table public.site_members drop constraint if exists site_members_teams_rule;
alter table public.site_members
  add constraint site_members_teams_rule
  check (teams <@ array['시공', '안전', '품질', '설비']::text[]);

-- 관리자: 구성원의 팀 정하기. 004와 같고 설비를 더함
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
  if not coalesce(p_teams, '{}') <@ array['시공', '안전', '품질', '설비']::text[] then
    raise exception '팀은 시공 · 안전 · 품질 · 설비 중에서 고릅니다' using errcode = '22023';
  end if;
  update public.site_members set teams = coalesce(p_teams, '{}')
  where site_id = p_site_id and user_id = p_user_id;
end $$;


-- ---------- 3. 사진 올리기: 감리 회원은 감리 분류만 ----------
drop policy if exists photos_add_member on public.photos;
create policy photos_add_member on public.photos for insert to authenticated
  with check (public.is_site_member(site_id)
              and uploader_id = auth.uid()
              and status = 'open'
              and (not public.is_site_supervisor(site_id)
                   or (is_supervision and not is_construction and not is_safety and not is_quality
                       and not is_facility and not is_urgent)));


-- ---------- 4. 긴급 알림 받는 사람: 설비팀 ----------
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
    case when v_photo.is_quality then '품질' end,
    case when v_photo.is_facility then '설비' end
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


-- ---------- 5. 열람용 뷰: 설비 칸 (새 칸은 끝에) ----------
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
       p.is_facility
from public.photos p
join public.spaces    sp on sp.id = p.space_id
join public.buildings b  on b.id  = sp.building_id
join public.sites     s  on s.id  = p.site_id
where p.canceled_at is null;


-- ---------- 6. 사진 고치기: 설비도 ----------
-- 008의 인자 11개짜리를 내리고 12개로. p_is_facility 를 생략하면(예전 웹) 설비 값은 그대로 둔다
drop function if exists public.edit_photo(uuid, boolean, boolean, boolean, boolean, text, text, text, text, text, text);

create or replace function public.edit_photo(
  p_photo_id uuid,
  p_is_construction boolean,
  p_is_safety boolean,
  p_is_quality boolean,
  p_is_supervision boolean,
  p_work_type text,
  p_note text,
  p_display_path text,
  p_thumb_path text,
  p_work_tech text default null,
  p_work_detail text default null,
  p_is_facility boolean default null
) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_old      public.photos := public.photo_for_me(p_photo_id);
  v_new      public.photos;
  v_facility boolean := coalesce(p_is_facility, v_old.is_facility);
  v_work     text := btrim(coalesce(p_work_type, ''));
  v_tech     text := nullif(btrim(coalesce(p_work_tech, '')), '');
  v_detail   text := nullif(btrim(coalesce(p_work_detail, '')), '');
  v_note     text := nullif(btrim(coalesce(p_note, '')), '');
begin
  if v_old.uploader_id <> auth.uid() and not public.is_site_admin(v_old.site_id) then
    raise exception '올린 사람이나 현장 관리자만 고칠 수 있습니다' using errcode = '42501';
  end if;
  if v_old.canceled_at is not null then
    raise exception '취소한 사진은 고칠 수 없습니다' using errcode = '22023';
  end if;
  if not (p_is_construction or p_is_safety or p_is_quality or v_facility or p_is_supervision) then
    raise exception '분류를 하나 이상 고르세요' using errcode = '22023';
  end if;
  if v_work = '' then
    raise exception '공종을 고르세요' using errcode = '22023';
  end if;
  if public.is_site_supervisor(v_old.site_id)
     and (p_is_construction or p_is_safety or p_is_quality or v_facility or not p_is_supervision) then
    raise exception '감리 회원은 감리 분류만 쓸 수 있습니다' using errcode = '42501';
  end if;
  if v_old.is_urgent and not (p_is_construction or p_is_safety or p_is_quality or v_facility) then
    raise exception '긴급 사진은 시공 · 안전 · 품질 · 설비 중 하나가 있어야 합니다' using errcode = '22023';
  end if;

  update public.photos
     set is_construction = p_is_construction,
         is_safety       = p_is_safety,
         is_quality      = p_is_quality,
         is_facility     = v_facility,
         is_supervision  = p_is_supervision,
         work_tech       = v_tech,
         work_type       = v_work,
         work_detail     = v_detail,
         note            = v_note,
         display_path    = p_display_path,
         thumb_path      = p_thumb_path,
         edited_at       = now()
   where id = p_photo_id
  returning * into v_new;

  insert into public.photo_edits (photo_id, site_id, action, editor_id, editor_name, before, after)
  values (p_photo_id, v_old.site_id, 'edit', auth.uid(), public.my_name(),
          jsonb_build_object('category', v_old.category_key, 'work_tech', v_old.work_tech, 'work_type', v_old.work_type,
                             'work_detail', v_old.work_detail, 'note', v_old.note,
                             'display_path', v_old.display_path, 'thumb_path', v_old.thumb_path),
          jsonb_build_object('category', v_new.category_key, 'work_tech', v_new.work_tech, 'work_type', v_new.work_type,
                             'work_detail', v_new.work_detail, 'note', v_new.note,
                             'display_path', v_new.display_path, 'thumb_path', v_new.thumb_path));
end $$;


-- ---------- 7. 권한 ----------
-- 뷰를 다시 만들었으면 권한도 다시 (002 · 003 · 004 와 같음)
revoke all on public.photo_list from anon;
grant select on public.photo_list to authenticated;

revoke execute on function public.edit_photo(uuid, boolean, boolean, boolean, boolean, text, text, text, text, text, text, boolean) from public, anon;
grant  execute on function public.edit_photo(uuid, boolean, boolean, boolean, boolean, text, text, text, text, text, text, boolean) to authenticated;


-- REST API가 바뀐 테이블을 바로 인식하도록
notify pgrst, 'reload schema';

-- 확인: 이 결과가 Run 아래에 표시됩니다
select
  (select count(*) from information_schema.columns
     where table_schema = 'public' and column_name = 'is_facility'
       and table_name in ('photos', 'photo_list'))                                        as 설비칸_2,
  (select pg_get_expr(adbin, adrelid) like '%설비,%감리,%' from pg_attrdef d
     join pg_attribute a on a.attrelid = d.adrelid and a.attnum = d.adnum
     where d.adrelid = 'public.photos'::regclass and a.attname = 'category_key')          as 조합순서_맞음,
  (select pg_get_constraintdef(oid) like '%설비%' from pg_constraint
     where conname = 'site_members_teams_rule')                                            as 설비팀,
  (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.proname = 'edit_photo')                              as 고치기함수_1;
