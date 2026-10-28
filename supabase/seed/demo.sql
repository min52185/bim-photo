-- ============================================================
-- demo.sql — 시연 · 테스트 데이터 (v2)
--
-- 먼저 할 것
--   1. migrations/002_v2.sql 실행
--   2. 대시보드 Authentication → Users → Add user 로 테스트 계정 3개 만들기
--      admin@bimphoto.test / worker@bimphoto.test / outsider@bimphoto.test
--      ("Auto Confirm User" 체크, 비밀번호는 직접 정해서 .env.local 에만 적기)
-- 그다음 SQL Editor 에 붙여넣고 Run. 여러 번 실행해도 안전합니다
--
-- 현장 세 개
--   SNOWDON  실제 시연 현장. 동 · 공간은 Revit 모델을 등록해서 채움 (A-01)
--   TEST     연결 테스트 전용. 테스트 사진은 여기에만 쌓여 시연 현장을 더럽히지 않음
--   OTHER    "다른 현장" 차단을 확인하기 위한 현장
-- ============================================================


-- ---------- 현장 ----------
insert into public.sites (code, name) values
  ('SNOWDON', 'Snowdon Towers 신축공사 (시연)'),
  ('TEST',    '연결 테스트 현장'),
  ('OTHER',   '다른 현장 (테스트)')
on conflict (code) do update set name = excluded.name;


-- ---------- 공종 기본 목록 (현장에서 바꿔도 됨) ----------
insert into public.work_types (site_id, name, sort_order)
select s.id, w.name, w.ord
from public.sites s
cross join (values
  ('안전시설', 1), ('가설', 2), ('토공', 3), ('철근', 4), ('거푸집', 5), ('콘크리트', 6),
  ('조적', 7), ('방수', 8), ('창호', 9), ('마감', 10), ('설비', 11), ('전기', 12)
) as w(name, ord)
where s.code in ('SNOWDON', 'TEST', 'OTHER')
on conflict (site_id, name) do update set sort_order = excluded.sort_order;


-- ---------- 테스트 계정의 이름과 소속 (계정이 있을 때만 연결) ----------
with u(email, display_name) as (values
  ('admin@bimphoto.test',    '김관리 (테스트 관리자)'),
  ('worker@bimphoto.test',   '이현장 (테스트 작성자)'),
  ('outsider@bimphoto.test', '박외부 (다른 현장)')
)
insert into public.profiles (user_id, display_name)
select a.id, u.display_name
from u join auth.users a on lower(a.email) = u.email
on conflict (user_id) do update set display_name = excluded.display_name;

with m(email, site_code, role) as (values
  ('admin@bimphoto.test',    'SNOWDON', 'admin'),
  ('admin@bimphoto.test',    'TEST',    'admin'),
  ('worker@bimphoto.test',   'SNOWDON', 'member'),
  ('worker@bimphoto.test',   'TEST',    'member'),
  ('outsider@bimphoto.test', 'OTHER',   'member')
)
insert into public.site_members (site_id, user_id, role)
select s.id, a.id, m.role
from m
join auth.users   a on lower(a.email) = m.email
join public.sites s on s.code = m.site_code
on conflict (site_id, user_id) do update set role = excluded.role;


-- ---------- 테스트 현장의 동 · 공간 ----------
insert into public.buildings (site_id, code, name)
select id, 'T1', '테스트동' from public.sites where code = 'TEST'
union all
select id, 'O1', '외부동' from public.sites where code = 'OTHER'
on conflict (site_id, code) do nothing;

insert into public.spaces (site_id, building_id, room_number, name, level, unit, space_type, area_m2)
select b.site_id, b.id, v.room_number, v.name, v.level, v.unit, v.space_type, v.area
from (values
  ('TEST',  'T1', 'T101-01', '거실',     '1F', '101',       '거실',   30.0),
  ('TEST',  'T1', 'T101-02', '욕실1',    '1F', '101',       '화장실',  4.5),
  ('TEST',  'T1', 'T1-C1',   '1층 복도', '1F', null::text,  '복도',   20.0),
  ('OTHER', 'O1', 'O101-01', '거실',     '1F', '101',       '거실',   30.0)
) as v(site_code, building_code, room_number, name, level, unit, space_type, area)
join public.sites     s on s.code = v.site_code
join public.buildings b on b.site_id = s.id and b.code = v.building_code
on conflict (building_id, room_number) do nothing;

-- 공간마다 QR 표식 1개 (코드는 무작위)
insert into public.location_tags (site_id, space_id, kind)
select sp.site_id, sp.id, 'qr'
from public.spaces sp
join public.sites s on s.id = sp.site_id
where s.code in ('TEST', 'OTHER')
  and not exists (select 1 from public.location_tags t
                  where t.space_id = sp.id and t.kind = 'qr' and t.active);


-- ---------- 확인 ----------
select
  (select count(*) from public.sites where code in ('SNOWDON', 'TEST', 'OTHER'))   as 현장_3,
  (select count(*) from public.work_types)                                          as 공종_36,
  (select count(*) from auth.users
     where lower(email) in ('admin@bimphoto.test', 'worker@bimphoto.test',
                            'outsider@bimphoto.test'))                              as 테스트계정_3,
  (select count(*) from public.site_members)                                        as 소속_5,
  (select count(*) from public.spaces sp join public.sites s on s.id = sp.site_id
     where s.code in ('TEST', 'OTHER'))                                             as 테스트공간_4,
  (select count(*) from public.location_tags t join public.sites s on s.id = t.site_id
     where s.code in ('TEST', 'OTHER'))                                             as "QR표식_4";
