-- ============================================================
-- 006_status_by_member.sql — 조치 완료는 감리를 뺀 구성원 모두가, 여러 장 한 번에 (결정 D-42)
-- 기준 문서: docs/data-model.md 10 · 17장
--
-- 실행: Supabase 대시보드 → SQL Editor 에 붙여넣고 Run. 여러 번 실행해도 안전합니다
--
-- ⚠ 먼저 005_keep_space_values.sql 이 적용돼 있어야 합니다
-- ⚠ 지금 배포된 웹은 이 파일을 적용해도 그대로 동작합니다. 웹을 올리기 전에 먼저 실행하세요
-- ============================================================


do $$
begin
  if to_regclass('public.photo_edits') is null then
    raise exception '먼저 004_photo_workflow.sql 을 실행하세요';
  end if;
end $$;


-- 조치 완료 · 되돌리기 (감리를 뺀 구성원, A-05). 이력은 그대로 남는다
create or replace function public.set_photo_status(p_photo_id uuid, p_status text) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_old public.photos := public.photo_for_me(p_photo_id);
begin
  if public.is_site_supervisor(v_old.site_id) then
    raise exception '감리 회원은 조치 상태를 바꿀 수 없습니다' using errcode = '42501';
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

-- 여러 장 한 번에. 한 장이라도 안 되면 모두 되돌린다. 한 번에 100장까지 (여러 장 받기와 같음)
create or replace function public.set_photos_status(p_photo_ids uuid[], p_status text) returns int
language plpgsql security definer set search_path = public as $$
declare
  v_id    uuid;
  v_count int := coalesce(array_length(p_photo_ids, 1), 0);
begin
  if v_count = 0 then
    raise exception '사진을 고르세요' using errcode = '22023';
  end if;
  if v_count > 100 then
    raise exception '한 번에 100장까지 바꿀 수 있습니다' using errcode = '22023';
  end if;
  foreach v_id in array p_photo_ids loop
    perform public.set_photo_status(v_id, p_status);
  end loop;
  return v_count;
end $$;

revoke execute on function public.set_photo_status(uuid, text)     from public, anon;
revoke execute on function public.set_photos_status(uuid[], text)  from public, anon;
grant  execute on function public.set_photo_status(uuid, text)     to authenticated;
grant  execute on function public.set_photos_status(uuid[], text)  to authenticated;


notify pgrst, 'reload schema';

-- 확인: 이 결과가 Run 아래에 표시됩니다. 둘 다 true 면 정상
select
  (select position('감리 회원은 조치 상태' in prosrc) > 0 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'set_photo_status') as 조치권한_바뀜,
  exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
          where n.nspname = 'public' and p.proname = 'set_photos_status') as 여러장_함수;
