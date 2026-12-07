-- ============================================================
-- 011_resolves_photo.sql — 조치 완료 사진을 조치 전 사진과 잇는다 (결정 D-52)
-- 기준 문서: docs/data-model.md 2장 photos, 12장, 17장
--
-- 실행: Supabase 대시보드 → SQL Editor 에 붙여넣고 Run. 여러 번 실행해도 안전합니다
--
-- ⚠ 먼저 010_action_state.sql 까지 적용돼 있어야 합니다
-- ⚠ 웹을 올리기 전에 먼저 실행하세요. SQL만 먼저 실행하면 예전 웹은 그대로 동작합니다
--
-- 하는 일
--   1. photos 에 resolves_photo_id 칸: 이 사진(조치 완료)이 어느 조치 전 사진을 고친 것인지. 안 이어도 된다
--   2. 이을 수 있는 것: 조치 완료 사진 → 같은 현장 · 같은 공간의 조치 필요 사진 (취소하지 않은 것).
--      한 조치 전 사진에 조치 완료 사진이 여럿 이어질 수 있다
--   3. photo_list 뷰에 resolves_photo_id, has_fix (조치 완료 사진이 이어진 조치 전 사진이면 true)
--      — 이어진 조치 전 사진의 보라색 · 3D 색은 화면이 has_fix 로 정한다 (action_state 는 그대로)
-- ============================================================


do $$
begin
  if not exists (select 1 from information_schema.columns
                 where table_schema = 'public' and table_name = 'photos' and column_name = 'action_state') then
    raise exception '먼저 010_action_state.sql 을 실행하세요';
  end if;
end $$;


-- ---------- 1. 칸 ----------
alter table public.photos
  add column if not exists resolves_photo_id uuid references public.photos (id) on delete set null;

create index if not exists photos_resolves_idx on public.photos (resolves_photo_id) where resolves_photo_id is not null;


-- ---------- 2. 이을 수 있는 사진인지 검사 ----------
-- 사진을 올릴 때(또 이 칸을 바꿀 때) 검사한다. 올린 사람의 권한으로는 남의 사진을 읽을 수 없는 경우가 있어 security definer
create or replace function public.photos_check_resolves() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_target public.photos;
begin
  if new.resolves_photo_id is null then
    return new;
  end if;
  if new.action_state <> 'done' then
    raise exception '조치 전 사진과 이을 수 있는 것은 조치 완료 사진뿐입니다' using errcode = '22023';
  end if;
  if new.resolves_photo_id = new.id then
    raise exception '자기 자신과는 이을 수 없습니다' using errcode = '22023';
  end if;

  select * into v_target from public.photos where id = new.resolves_photo_id;
  if not found or v_target.site_id <> new.site_id or v_target.space_id <> new.space_id then
    raise exception '같은 공간의 조치 전 사진만 이을 수 있습니다' using errcode = '22023';
  end if;
  if v_target.canceled_at is not null then
    raise exception '취소한 사진과는 이을 수 없습니다' using errcode = '22023';
  end if;
  if v_target.action_state <> 'needed' then
    raise exception '조치 필요 사진과만 이을 수 있습니다' using errcode = '22023';
  end if;
  return new;
end $$;

drop trigger if exists photos_resolves_check on public.photos;
create trigger photos_resolves_check
  before insert or update of resolves_photo_id on public.photos
  for each row execute function public.photos_check_resolves();


-- ---------- 3. 열람용 뷰: resolves_photo_id · has_fix (새 칸은 끝에) ----------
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
       p.action_state,
       p.resolves_photo_id,
       exists (select 1 from public.photos c
                where c.resolves_photo_id = p.id and c.canceled_at is null) as has_fix
from public.photos p
join public.spaces    sp on sp.id = p.space_id
join public.buildings b  on b.id  = sp.building_id
join public.sites     s  on s.id  = p.site_id
where p.canceled_at is null;


-- ---------- 4. 권한 ----------
revoke all on public.photo_list from anon;
grant select on public.photo_list to authenticated;

revoke execute on function public.photos_check_resolves() from public, anon, authenticated;


-- REST API가 바뀐 테이블을 바로 인식하도록
notify pgrst, 'reload schema';

-- 확인: 이 결과가 Run 아래에 표시됩니다. 모두 true 면 정상
select
  exists (select 1 from information_schema.columns
          where table_schema = 'public' and table_name = 'photos' and column_name = 'resolves_photo_id')   as 칸_있음,
  exists (select 1 from information_schema.columns
          where table_schema = 'public' and table_name = 'photo_list' and column_name = 'has_fix')          as 뷰에_있음,
  exists (select 1 from pg_trigger where tgname = 'photos_resolves_check' and not tgisinternal)             as 검사_있음;
