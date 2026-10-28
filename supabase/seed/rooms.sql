-- 자동 생성 파일 — 직접 고치지 마세요
-- 원본: supabase/seed/rooms.csv (Revit 방 일람표)  /  생성: node supabase/seed/csv_to_sql.mjs
-- 방 54개. 면적은 SF × 0.092903 로 ㎡ 변환
-- 여러 번 실행해도 안전합니다 (같은 번호는 이름 · 층 · 면적만 갱신)

insert into public.rooms (room_number, name, level, area_m2) values
  ('E1', 'Elevator', 'Parking', 5.76),
  ('P01', 'Parking Garage', 'Parking', 957.55),
  ('P02', 'Machine RM', 'Parking', 5.48),
  ('P03', 'Machine RM', 'Parking', 5.3),
  ('P04', 'Storage', 'Parking', 5.3),
  ('P05', 'Utility', 'Parking', 45.8),
  ('101', 'Café', 'L1 - Block 35', 59.74),
  ('102', 'Café Kitchen', 'L1 - Block 35', 40.23),
  ('103', 'Outdoor Covered Dining', 'L1 - Block 35', 62.71),
  ('104', 'Pocket Park', 'L1 - Block 35', 165),
  ('S1', 'Stair', 'L1 - Block 35', 17.19),
  ('105', 'Commercial/Retail', 'L1 - Block 37', 137.96),
  ('106', 'Residential Lobby', 'L1 - Block 37', 88.54),
  ('107', 'Utility', 'L1 - Block 37', 34.28),
  ('E2', 'Elevator', 'L1 - Block 37', 5.76),
  ('S2', 'Stair', 'L1 - Block 37', 17.93),
  ('108', 'Commercial/Retail', 'L1 - Block 43', 213.96),
  ('109', 'Commercial/Retail', 'L1 - Block 43', 105.26),
  ('200', 'Mezzanine Dining', 'L2', 78.87),
  ('201', 'Corridor', 'L2', 55.37),
  ('202', 'Live/Work Unit', 'L2', 77.95),
  ('203', 'Studio Unit', 'L2', 55.09),
  ('204', 'Two Story Studio Unit', 'L2', 52.86),
  ('205', 'Live/Work Unit', 'L2', 102.66),
  ('S3', 'Stair', 'L2', 16.72),
  ('301', 'Office Unit', 'L3', 225.29),
  ('302', 'Corridor', 'L3', 61.04),
  ('303', 'Live/Work Unit', 'L3', 77.95),
  ('304', 'Studio Unit', 'L3', 55.09),
  ('306', 'Live/Work Unit', 'L3', 106.37),
  ('307', 'Live/Work Unit', 'L3', 102.66),
  ('308', 'Live/Work Unit', 'L3', 54.16),
  ('309', 'Live/Work Unit', 'L3', 71.16),
  ('401', 'Office Unit', 'L4', 216),
  ('402', 'Corridor', 'L4', 59.27),
  ('403', 'Live/Work Unit', 'L4', 78.04),
  ('404', 'Studio Unit', 'L4', 55.09),
  ('405', 'Live/Work Loft Unit', 'L4', 67.17),
  ('406', 'Two Story Studio Unit', 'L4', 52.95),
  ('407', 'Live/Work Unit', 'L4', 106.47),
  ('408', 'Live/Work Unit', 'L4', 102.66),
  ('409', 'Live/Work Unit', 'L4', 54.16),
  ('410', 'Live/Work Unit', 'L4', 71.35),
  ('501', 'Office Unit', 'L5', 207.55),
  ('502', 'Corridor', 'L5', 75.44),
  ('503', 'Green Roof', 'L5', 28.24),
  ('504', 'Studio Unit', 'L5', 55.09),
  ('505', 'Green Roof', 'L5', 74.69),
  ('506', 'Live/Work Unit', 'L5', 102.66),
  ('507', 'Live/Work Unit', 'L5', 85.01),
  ('507A', 'Private Patio', 'L5', 18.95),
  ('R100', 'Green Roof', 'Green Roof Hardscape', 480.96),
  ('R101', 'Bandstand', 'Green Roof Hardscape', 68.19),
  ('R103', 'Storage', 'Green Roof Hardscape', 10.78)
on conflict (room_number) do update
  set name    = excluded.name,
      level   = excluded.level,
      area_m2 = excluded.area_m2;

-- 확인: 이 결과가 Run 아래에 표시됩니다
select
  (select count(*) from public.rooms)                          as rooms_방개수,
  (select count(*) from public.photos)                         as photos_사진수,
  (select public from storage.buckets where id = 'photos')     as photos_버킷_공개,
  (select count(*) from pg_policies
     where policyname in ('rooms_read', 'photos_read', 'photos_add',
                          'photos_bucket_read', 'photos_bucket_upload')) as 정책수_5여야정상;
