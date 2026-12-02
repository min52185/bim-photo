-- ============================================================
-- 008_work_type_levels.sql — 공종을 기술 › 공종 › 세부공종 세 단계로 (결정 D-48)
-- 기준 문서: docs/data-model.md 2장 work_types · photos, 4장 보드판, 17장
--
-- 실행: Supabase 대시보드 → SQL Editor 에 붙여넣고 Run. 여러 번 실행해도 안전합니다
--
-- ⚠ 먼저 007_realtime.sql 까지 적용돼 있어야 합니다
-- ⚠ 지금 배포된 웹은 이 파일을 적용해도 그대로 동작합니다(공종 한 단계로 보임). 웹을 올리기 전에 먼저 실행하세요
--
-- 하는 일
--   1. work_types 에 기술(tech) · 세부공종(detail) 칸 추가. 한 줄 = 고를 수 있는 길 하나
--   2. photos 에 work_tech · work_detail 칸 추가. work_type 은 그대로 "공종"(필수)
--   3. 기본 공종 목록 201줄(기술 7 · 공종 60)을 함수 하나에 두고, 현장 만들기 · 시드 · 이 파일이 같이 씀
--   4. 예전 기본 목록 12개(안전시설 · 가설 · 토공 …)를 새 목록으로 바꿈. 이미 올린 사진의 공종 글자는 그대로
--   5. photo_list 뷰 · edit_photo 함수에 새 칸 반영
-- ============================================================


do $$
begin
  if to_regclass('public.photo_edits') is null then
    raise exception '먼저 004_photo_workflow.sql ~ 007_realtime.sql 을 실행하세요';
  end if;
end $$;


-- ---------- 1. 공종 목록: 기술 · 세부공종 칸 ----------
alter table public.work_types
  add column if not exists tech   text not null default '',   -- 기술 (건축 · 기계 · 전기 …). 비면 "기타"
  add column if not exists detail text not null default '';   -- 세부공종. 비면 공종만 고르는 줄

alter table public.work_types drop constraint if exists work_types_site_id_name_key;
alter table public.work_types drop constraint if exists work_types_path_key;
alter table public.work_types
  add constraint work_types_path_key unique (site_id, tech, name, detail);


-- ---------- 2. 사진: 기술 · 세부공종 칸 ----------
alter table public.photos
  add column if not exists work_tech   text,   -- 기술. 직접 입력한 공종이면 비어 있음
  add column if not exists work_detail text;   -- 세부공종. 고르지 않았으면 비어 있음

alter table public.photos drop constraint if exists photos_work_levels_rule;
alter table public.photos
  add constraint photos_work_levels_rule
  check ((work_tech is null or btrim(work_tech) <> '') and (work_detail is null or btrim(work_detail) <> ''));


-- ---------- 3. 기본 공종 목록 (기술 › 공종 › 세부공종) ----------
-- 출처: 콘보(Conbo) 현장 사진 앱의 기술 · 공종 · 세부공종 목록 (2026-12-02). 하자점검 · 해체는 뺌,
-- 맞춤법만 고침(흡음 · PVC · 슬리브 · 덕트), 공종과 이름이 같은 세부공종은 비움. 원본은 seed/work_types.json
create or replace function public.default_work_types()
returns table (tech text, name text, detail text, sort_order int)
language sql immutable set search_path = public as $$
  select * from (values
    ('공통', '안전시설', '', 1),
    ('건축', '공통가설공사', '가설사무소설치', 2),
    ('건축', '공통가설공사', '가설울타리 설치', 3),
    ('건축', '공통가설공사', '이동식화장실', 4),
    ('건축', '가설공사', '규준틀 설치', 5),
    ('건축', '가설공사', '시스템비계 설치', 6),
    ('건축', '가설공사', '시스템동바리 설치', 7),
    ('건축', '가설공사', '강관동바리 설치', 8),
    ('건축', '가설공사', '가설계단 설치', 9),
    ('건축', '가설공사', '보양재 설치', 10),
    ('건축', '토공사', '토공사', 11),
    ('건축', '토공사', '흙막이공사', 12),
    ('건축', '토공사', '가시설공사', 13),
    ('건축', '지정 및 기초공사', '기초지정공사', 14),
    ('건축', '지정 및 기초공사', '강관파일공사', 15),
    ('건축', '지정 및 기초공사', '시트파일 공사', 16),
    ('건축', '철근콘크리트공사', '철근배근', 17),
    ('건축', '철근콘크리트공사', '콘크리트 타설', 18),
    ('건축', '철근콘크리트공사', '단열재 설치', 19),
    ('건축', '철근콘크리트공사', '거푸집 공사', 20),
    ('건축', '철근콘크리트공사', '먹메김', 21),
    ('건축', '철골공사', '철골세우기', 22),
    ('건축', '철골공사', '철골조립공사', 23),
    ('건축', '조적공사', '벽돌공사', 24),
    ('건축', '조적공사', '블록공사', 25),
    ('건축', '조적공사', '사춤공사', 26),
    ('건축', '방수공사', '방수몰탈바름', 27),
    ('건축', '방수공사', '보호몰탈바름', 28),
    ('건축', '방수공사', '수밀코킹공사', 29),
    ('건축', '방수공사', '시멘트액체방수공사', 30),
    ('건축', '방수공사', '우레탄방수공사', 31),
    ('건축', '방수공사', '시트방수공사', 32),
    ('건축', '방수공사', '탄성도막방수', 33),
    ('건축', '석공사', '석공사(외벽)', 34),
    ('건축', '석공사', '마블 세면대 설치', 35),
    ('건축', '석공사', '인조석공사', 36),
    ('건축', '석공사', '인조석 붙임', 37),
    ('건축', '석공사', '화강석 붙임', 38),
    ('건축', '타일공사', '타일붙이기', 39),
    ('건축', '타일공사', '바탕몰탈 붙임', 40),
    ('건축', '미장공사', '콘크리트 기계미장', 41),
    ('건축', '미장공사', '모르타르 바름', 42),
    ('건축', '미장공사', '콘크리트 면처리', 43),
    ('건축', '미장공사', '판넬히팅', 44),
    ('건축', '미장공사', '충전', 45),
    ('건축', '수장/목공사', '도배바름', 46),
    ('건축', '수장/목공사', '경량천정틀 설치', 47),
    ('건축', '수장/목공사', '건식칸막이 설치', 48),
    ('건축', '수장/목공사', '석고보드 붙임', 49),
    ('건축', '수장/목공사', '내수합판 붙임', 50),
    ('건축', '수장/목공사', '철전재 붙임', 51),
    ('건축', '수장/목공사', '화장실칸막이', 52),
    ('건축', '수장/목공사', '욕실 SMC 천장공사', 53),
    ('건축', '수장/목공사', '흡음보드 붙임', 54),
    ('건축', '수장/목공사', '몰딩설치', 55),
    ('건축', '수장/목공사', 'PVC타일깔기', 56),
    ('건축', '수장/목공사', '바닥마루설치', 57),
    ('건축', '수장/목공사', '단열재 설치', 58),
    ('건축', '커튼월공사', '커튼월 공사', 59),
    ('건축', '커튼월공사', '커튼월 백판넬 설치', 60),
    ('건축', '금속공사', '잡철물공사', 61),
    ('건축', '금속공사', '알루미늄 패널공사', 62),
    ('건축', '금속공사', '난간대공사', 63),
    ('건축', '금속공사', '트렌치공사', 64),
    ('건축', '금속공사', '후레싱공사', 65),
    ('건축', '금속공사', '조명박스', 66),
    ('건축', '창호공사', '커튼월공사', 67),
    ('건축', '창호공사', '유리문 설치', 68),
    ('건축', '창호공사', '창호설치공사', 69),
    ('건축', '창호공사', '하드웨어설치', 70),
    ('건축', '유리공사', '거울설치', 71),
    ('건축', '유리공사', '샤워칸막이설치', 72),
    ('건축', '유리공사', '코킹공사', 73),
    ('건축', '유리공사', '창호유리설치', 74),
    ('건축', '도장공사', 'VP도장공사', 75),
    ('건축', '도장공사', '수성페인트공사', 76),
    ('건축', '도장공사', '유성페인트공사', 77),
    ('건축', '도장공사', '장애인표시마킹', 78),
    ('건축', '도장공사', '안전페인트', 79),
    ('건축', '지붕홈통공사', '지붕공사', 80),
    ('건축', '지붕홈통공사', '홈통공사', 81),
    ('건축', '지붕홈통공사', '외단열공사', 82),
    ('건축', '조립식패널/목구조공사', '경량철골공사', 83),
    ('건축', '조립식패널/목구조공사', '목구조공사', 84),
    ('건축', '조립식패널/목구조공사', '샌드위치패널공사', 85),
    ('건축', '조립식패널/목구조공사', 'AL 패널공사', 86),
    ('건축', '기타공사', '소방관진입창표시', 87),
    ('건축', '기타공사', '매립식점자블럭', 88),
    ('건축', '기타공사', '점자표지판', 89),
    ('건축', '기타공사', '장애인주차표지판', 90),
    ('건축', '기타공사', '완강기', 91),
    ('건축', '기타공사', '배수판설치', 92),
    ('건축', '조경식재/시설물공사', '조경식재공사', 93),
    ('건축', '조경식재/시설물공사', '투수블럭공사', 94),
    ('건축', '옥외공사', '전기인입공사', 95),
    ('건축', '옥외공사', '수도인입공사', 96),
    ('건축', '승강기공사', '엘리베이터 설치', 97),
    ('기계', '기계설비공사', '슬리브설치공사', 98),
    ('기계', '기계설비공사', '배관설치공사', 99),
    ('기계', '기계설비공사', '기계실배관공사', 100),
    ('기계', '기계설비공사', '난방코일설치공사', 101),
    ('기계', '기계설비공사', '덕트설치공사', 102),
    ('기계', '기계설비공사', '건식AD설치공사', 103),
    ('기계', '기계설비공사', '수압시험', 104),
    ('기계', '기계설비공사', '내진설치공사', 105),
    ('기계', '기계설비공사', '열선공사', 106),
    ('기계', '기계설비공사', '보온공사', 107),
    ('기계', '기계설비공사', '지열설치공사', 108),
    ('기계', '기계설비공사', '위생기구설치공사', 109),
    ('소방', '소방기계공사', '배관 설치공사', 110),
    ('소방', '소방기계공사', '슬리브 설치공사', 111),
    ('소방', '소방기계공사', '소화펌프 및 주위배관설치공사', 112),
    ('소방', '소방기계공사', '수압시험', 113),
    ('소방', '소방기계공사', '내진공사', 114),
    ('소방', '소방기계공사', '열선공사', 115),
    ('소방', '소방기계공사', '보온공사', 116),
    ('소방', '소방기계공사', '제연덕트공사', 117),
    ('소방', '소방기계공사', '피난기구', 118),
    ('소방', '소방기계공사', '가스계소화설비배관공사', 119),
    ('소방', '소방기계공사', '소방용기계기구 설치', 120),
    ('소방', '소방전기공사', '박스 및 배관공사', 121),
    ('소방', '소방전기공사', '배선입선', 122),
    ('소방', '소방전기공사', '유도등', 123),
    ('소방', '소방전기공사', '비상콘센트', 124),
    ('소방', '소방전기공사', '무선통신보조설비', 125),
    ('소방', '소방전기공사', '소방용기계기구 설치', 126),
    ('전기', '배관공사', '', 127),
    ('전기', '배선공사', '', 128),
    ('전기', '수·배전설비공사', '', 129),
    ('전기', '발전기 설치공사', '', 130),
    ('전기', '인입공사', '', 131),
    ('전기', '특고압 인입공사', '', 132),
    ('전기', '전력간선공사', '', 133),
    ('전기', '동력설비공사', '', 134),
    ('전기', '조명기구공사', '', 135),
    ('전기', '배선기구공사', '', 136),
    ('전기', '피뢰설비공사', '', 137),
    ('전기', '접지설비공사', '', 138),
    ('전기', '원격검침공사', '배관공사', 139),
    ('전기', '원격검침공사', '배선공사', 140),
    ('전기', '원격검침공사', '장비 설치공사', 141),
    ('전기', '전기공사', '전선관배관', 142),
    ('전기', '전기공사', '분전반설치', 143),
    ('토목', '측량', '', 144),
    ('토목', '흙막이가시설', '차수그라우팅', 145),
    ('토목', '흙막이가시설', '어스앵커', 146),
    ('토목', '흙막이가시설', '띠장 및 토류판', 147),
    ('토목', '흙막이가시설', '건축기초 터파기', 148),
    ('토목', '흙막이가시설', 'SIDE PILE 천공 및 근입', 149),
    ('토목', '흙막이가시설', 'SIDE PILE 위치 측량', 150),
    ('토목', '절토부 패널옹벽', '유공관 부설', 151),
    ('토목', '절토부 패널옹벽', '기초, 락볼트 및 패널', 152),
    ('토목', '절토부 패널옹벽', '거푸집', 153),
    ('토목', '절토부 패널옹벽', '콘크리트 타설', 154),
    ('토목', '토공사', '암반굴착(발파)', 155),
    ('토목', '토공사', '기초', 156),
    ('토목', '토공사', '락볼트 및 패널시공', 157),
    ('토목', '토공사', '유공관 부설', 158),
    ('통신', '배관공사', '슬라브 배관', 159),
    ('통신', '배관공사', '조적, 경량벽체 배관', 160),
    ('통신', '배관공사', '노출 배관', 161),
    ('통신', '함설치공사', '방송단자함', 162),
    ('통신', '함설치공사', 'TV증폭기함', 163),
    ('통신', '함설치공사', '중계장치함(FM/DMB)', 164),
    ('통신', '함설치공사', '약전단자함(CCTV)', 165),
    ('통신', '함설치공사', '약전단자함(비상벨)', 166),
    ('통신', '함설치공사', '중간단자함(랙 포함)', 167),
    ('통신', '함설치공사', '세대단자함', 168),
    ('통신', '배선공사', '수평배선(세대)', 169),
    ('통신', '배선공사', '간선배선', 170),
    ('통신', '기구설치공사', '모듈라잭, TV수구', 171),
    ('통신', '기구설치공사', '스피커', 172),
    ('통신', '기구설치공사', '중계기(FM/T-DMB)', 173),
    ('통신', '기기설치공사', '안테나(지상파, 위성)', 174),
    ('통신', '기기설치공사', 'HEADEND', 175),
    ('통신', '기기설치공사', 'MDF(전화/데이터)', 176),
    ('통신', '기기설치공사', '인터폰', 177),
    ('통신', '기기설치공사', '무선 A.P', 178),
    ('통신', '기기설치공사', '비디오폰, 도어카메라, 감지기, 욕실비상호출', 179),
    ('통신', '기기설치공사', '비상통화장치(비상벨)', 180),
    ('통신', '기기설치공사', '비상호출운용PC, 중앙제어기 포함 등', 181),
    ('통신', '기기설치공사', '홈넷서버, 스위칭허브, 경비실기 등', 182),
    ('통신', '기기설치공사', '원격검침주장치(DCU 포함)', 183),
    ('통신', '접지공사', '접지단자함', 184),
    ('통신', '옥외통신공사', '맨홀(수공), 지중관로', 185),
    ('통신', '옥외통신공사', '옥외 스피커', 186),
    ('통신', '옥외통신공사', '옥외 CCTV카메라', 187),
    ('통신', '감시카메라설비공사', '층별유도안내판(입구종합안내판 포함)', 188),
    ('통신', '감시카메라설비공사', 'NVR(CCTV콘솔포함)', 189),
    ('통신', '감시카메라설비공사', '어안카메라', 190),
    ('통신', '감시카메라설비공사', 'CCTV카메라', 191),
    ('통신', '주차관제설비공사', '검지기, 루프코일, 장내경광등', 192),
    ('통신', '주차관제설비공사', '주차유도등', 193),
    ('통신', '주차관제설비공사', '자동차단기(LPR포함), 무인정산기, 운영PC', 194),
    ('통신', '방송설비공사', '전관방송앰프', 195),
    ('통신', 'A.V설비공사', '오디오, 비디오 기기', 196),
    ('통신', '빌딩안내설비공사', '키오스크, 모니터, 운영PC', 197),
    ('통신', '출입통제실설비공사', '지문인식기(카드), EXIT버튼, Lock금구', 198),
    ('통신', '출입통제실설비공사', '운영PC(S/W 포함)', 199),
    ('통신', '통합SI설비공사', '서버, 모니터, 소프트웨어', 200),
    ('통신', 'FMS설비공사', '서버, 소프트웨어', 201)
  ) as w(tech, name, detail, sort_order);
$$;

-- 한 현장에 기본 목록을 넣는다. 이미 있는 줄은 순서만 맞춘다
create or replace function public.add_default_work_types(p_site_id uuid) returns void
language sql security definer set search_path = public as $$
  insert into public.work_types (site_id, tech, name, detail, sort_order)
  select p_site_id, d.tech, d.name, d.detail, d.sort_order
  from public.default_work_types() d
  on conflict (site_id, tech, name, detail) do update set sort_order = excluded.sort_order;
$$;

-- 이미 있는 현장: 예전 기본 목록 12개를 지우고 새 목록을 넣는다 (사진은 work_types 를 참조하지 않음)
delete from public.work_types
 where tech = '' and detail = ''
   and name in ('안전시설', '가설', '토공', '철근', '거푸집', '콘크리트',
                '조적', '방수', '창호', '마감', '설비', '전기');

select public.add_default_work_types(s.id) from public.sites s;


-- ---------- 4. 현장 만들기: 새 기본 목록 (003 과 같고 공종 부분만 다름) ----------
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

  -- 기본 공종 목록: 기술 › 공종 › 세부공종 (D-48)
  perform public.add_default_work_types(v_id);

  return v_id;
exception
  when unique_violation then
    raise exception '이미 쓰고 있는 현장 코드입니다 (%)', v_code using errcode = '23505';
end $$;


-- ---------- 5. 열람용 뷰: 기술 · 세부공종 ----------
-- 새 칸은 끝에 붙여야 create or replace 가 된다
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
       p.work_detail
from public.photos p
join public.spaces    sp on sp.id = p.space_id
join public.buildings b  on b.id  = sp.building_id
join public.sites     s  on s.id  = p.site_id
where p.canceled_at is null;


-- ---------- 6. 사진 고치기: 기술 · 세부공종도 ----------
-- 예전 함수(인자 9개)를 내리고 인자 11개로. 새 두 인자는 기본값이 있어 예전 웹의 호출도 그대로 된다
drop function if exists public.edit_photo(uuid, boolean, boolean, boolean, boolean, text, text, text, text);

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
  p_work_detail text default null
) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_old    public.photos := public.photo_for_me(p_photo_id);
  v_new    public.photos;
  v_work   text := btrim(coalesce(p_work_type, ''));
  v_tech   text := nullif(btrim(coalesce(p_work_tech, '')), '');
  v_detail text := nullif(btrim(coalesce(p_work_detail, '')), '');
  v_note   text := nullif(btrim(coalesce(p_note, '')), '');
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
revoke execute on function public.default_work_types()            from public, anon, authenticated;
revoke execute on function public.add_default_work_types(uuid)    from public, anon, authenticated;
revoke execute on function public.edit_photo(uuid, boolean, boolean, boolean, boolean, text, text, text, text, text, text) from public, anon;
grant  execute on function public.edit_photo(uuid, boolean, boolean, boolean, boolean, text, text, text, text, text, text) to authenticated;


-- REST API가 바뀐 테이블을 바로 인식하도록
notify pgrst, 'reload schema';

-- 확인: 이 결과가 Run 아래에 표시됩니다
select
  (select count(*) from public.default_work_types())                                     as 기본목록_201,
  (select count(*) from information_schema.columns
     where table_schema = 'public'
       and ((table_name = 'work_types' and column_name in ('tech', 'detail'))
         or (table_name = 'photos'     and column_name in ('work_tech', 'work_detail'))
         or (table_name = 'photo_list' and column_name in ('work_tech', 'work_detail'))))  as 새칸_6,
  (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.proname = 'edit_photo')                              as 고치기함수_1,
  not exists (select 1 from public.sites s
              where (select count(*) from public.work_types w where w.site_id = s.id) < 201) as 모든현장_새목록;
