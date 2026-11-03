-- ============================================================
-- 005_keep_space_values.sql — 다시 등록해도 호 · 공간종류가 비워지지 않게 (결정 D-41)
-- 기준 문서: docs/data-model.md 11장
--
-- 실행: Supabase 대시보드 → SQL Editor 에 붙여넣고 Run. 여러 번 실행해도 안전합니다
--
-- ⚠ 먼저 004_photo_workflow.sql 이 적용돼 있어야 합니다
-- ============================================================


do $$
begin
  if to_regclass('public.photo_edits') is null then
    raise exception '먼저 004_photo_workflow.sql 을 실행하세요';
  end if;
end $$;


-- 공간 등록. 002와 같고, 이미 있는 공간의 호 · 공간종류는 새 값이 있을 때만 바꾼다.
-- 모델 준비 전의 모델을 다시 읽어도 애드인 파일로 넣은 값이 지워지지 않는다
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
    insert into public.spaces as sp (site_id, building_id, room_number, name, level, unit, space_type, area_m2, revit_unique_id)
    select p_site_id, building_id, room_number, name, level, unit, space_type, area_m2, revit_unique_id
    from src
    on conflict (building_id, room_number) do update
      set name            = excluded.name,
          level           = excluded.level,
          unit            = coalesce(excluded.unit, sp.unit),
          space_type      = coalesce(excluded.space_type, sp.space_type),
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


notify pgrst, 'reload schema';

-- 확인: 이 결과가 Run 아래에 표시됩니다. true 면 정상
select position('coalesce(excluded.space_type' in prosrc) > 0 as 공간종류_보호
from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public' and p.proname = 'register_spaces';
