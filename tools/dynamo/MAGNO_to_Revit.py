# -*- coding: utf-8 -*-
"""
MAGNO MultiLevel JSON  ->  Revit 모델 생성 스크립트
Dynamo Python Script 노드에 붙여넣어 실행합니다.

대상 : Revit 2026 / Dynamo (CPython3)
      * IronPython2 엔진에서도 동작하도록 f-string 대신 .format() 사용
입력 : khueng_MultiLevel.json  (powered by MAGNO)
출력 : Level / Wall / RoomSeparationLine / Room  + 호실 매핑 CSV

생성 순서
  1단계  Level          층 생성
  2단계  WallType/Wall  두께별 벽 타입 생성 후 벽 배치
  3단계  Room           방 경계선(분리선) + Room 배치 + 번호 부여
  4단계  Door/Window    문·창 배치 (선택, 기본 꺼짐)

Room 번호는 비콘 Minor 값과 1:1로 매칭되는 키이므로
실행 후 생성되는 CSV를 편집해 실제 호실번호로 바꾸고 재실행하면 됩니다.
"""

# =====================================================================
#  설정 — 이 블록만 수정하면 됩니다
# =====================================================================

JSON_PATH = r"C:\Users\Nam Kyeong Min\Desktop\시스템설계\레빗 파일\레빗 파일\MAGNO 산출물_Masterjson\khueng_MultiLevel.json"
CSV_OUT   = r"C:\Users\Nam Kyeong Min\Desktop\시스템설계\rooms_mapping.csv"

# 실제 호실번호를 담은 CSV 경로 (선택).
# 형식:  space_id,number,name        예) 1F__sw1,105,강의실
# 비워두면 아래 ROOM_NUMBER_START 기준으로 자동 번호를 매깁니다.
ROOM_NUMBER_CSV = ""

# 단계별 on/off — 처음에는 1~3단계만 켜고 결과를 확인하세요
CREATE_LEVELS   = True
CREATE_WALLS    = True
CREATE_ROOMS    = True
CREATE_OPENINGS = False      # 문·창. 가장 실패 확률이 높아 기본 꺼짐

THICKNESS_ROUND_MM = 10      # 벽 두께 반올림 단위(mm). 타입 수를 줄여줍니다
MIN_WALL_LEN_MM    = 2.0     # 이보다 짧은 벽은 건너뜀 (Revit 최소 길이 제한)
ROOM_NUMBER_START  = {"1F": 101, "2F": 201}   # 층별 시작 호실번호
DEFAULT_START      = 901                       # 위 표에 없는 층

# =====================================================================
#  이하 수정 불필요
# =====================================================================

import clr
import json
import os
import codecs

clr.AddReference("RevitAPI")
clr.AddReference("RevitServices")

from Autodesk.Revit.DB import (
    FilteredElementCollector, Level, Wall, WallType, WallKind,
    XYZ, UV, Line, CurveArray, SketchPlane, Plane,
    ViewPlan, ViewFamilyType, ViewFamily,
    UnitUtils, UnitTypeId, FamilySymbol, BuiltInCategory,
    BuiltInParameter, ElementId,
)
from Autodesk.Revit.DB.Structure import StructuralType
from RevitServices.Persistence import DocumentManager
from RevitServices.Transactions import TransactionManager

doc = DocumentManager.Instance.CurrentDBDocument

log = []
def say(msg):
    log.append(str(msg))


# ---------------------------------------------------------------- 단위
def mm(v):
    """밀리미터 -> Revit 내부단위(피트)"""
    return UnitUtils.ConvertToInternalUnits(float(v), UnitTypeId.Millimeters)


# ------------------------------------------------------------ 기하 보조
def poly_centroid(pts):
    """다각형 무게중심 (shoelace). pts = [(x,y), ...] 단위 mm"""
    n = len(pts)
    a = cx = cy = 0.0
    for i in range(n):
        x0, y0 = pts[i]
        x1, y1 = pts[(i + 1) % n]
        cross = x0 * y1 - x1 * y0
        a  += cross
        cx += (x0 + x1) * cross
        cy += (y0 + y1) * cross
    a *= 0.5
    if abs(a) < 1e-9:
        return (sum(p[0] for p in pts) / n, sum(p[1] for p in pts) / n)
    return (cx / (6.0 * a), cy / (6.0 * a))


def point_in_poly(x, y, pts):
    """Ray casting. 경계 위 점은 보장하지 않음"""
    inside = False
    n = len(pts)
    j = n - 1
    for i in range(n):
        xi, yi = pts[i]
        xj, yj = pts[j]
        if (yi > y) != (yj > y):
            denom = (yj - yi) if abs(yj - yi) > 1e-12 else 1e-12
            if x < (xj - xi) * (y - yi) / denom + xi:
                inside = not inside
        j = i
    return inside


def interior_point(pts):
    """Room 배치용 내부 점. L자형 방은 무게중심이 밖으로 나가므로 보정"""
    c = poly_centroid(pts)
    if point_in_poly(c[0], c[1], pts):
        return c
    xs = [p[0] for p in pts]
    ys = [p[1] for p in pts]
    x0, x1 = min(xs), max(xs)
    y0, y1 = min(ys), max(ys)
    best, best_margin = None, -1.0
    for i in range(1, 20):
        for j in range(1, 20):
            x = x0 + (x1 - x0) * i / 20.0
            y = y0 + (y1 - y0) * j / 20.0
            if point_in_poly(x, y, pts):
                margin = min(x - x0, x1 - x, y - y0, y1 - y)
                if margin > best_margin:
                    best_margin, best = margin, (x, y)
    return best if best else c


def pts_of(space):
    bp = space["geometry"]["boundaryPoints"]
    return [(float(p["x"]), float(p["y"])) for p in bp]


def eid_str(eid):
    """ElementId -> 문자열. Revit 2024+ 는 .Value, 이전은 .IntegerValue"""
    for attr in ("Value", "IntegerValue"):
        if hasattr(eid, attr):
            try:
                return str(getattr(eid, attr))
            except Exception:
                pass
    return str(eid)


# ------------------------------------------------------------ 요소 조회
def get_or_create_level(name, elev_ft):
    for lv in FilteredElementCollector(doc).OfClass(Level):
        if lv.Name == name:
            return lv, False
    lv = Level.Create(doc, elev_ft)
    try:
        lv.Name = name
    except Exception:
        pass            # 동일 이름이 이미 있으면 Revit 자동 이름 유지
    return lv, True


def find_base_walltype():
    """레이어가 1개인 Basic 벽 타입을 우선 선택 (두께 변경이 안전)"""
    fallback = None
    for wt in FilteredElementCollector(doc).OfClass(WallType):
        try:
            if wt.Kind != WallKind.Basic:
                continue
            cs = wt.GetCompoundStructure()
            if cs is None:
                continue
            if cs.LayerCount == 1:
                return wt
            if fallback is None:
                fallback = wt
        except Exception:
            continue
    return fallback


_wt_cache = {}
def get_walltype(th_mm, base_wt):
    key = int(round(float(th_mm) / THICKNESS_ROUND_MM) * THICKNESS_ROUND_MM)
    if key <= 0:
        key = THICKNESS_ROUND_MM
    if key in _wt_cache:
        return _wt_cache[key]

    name = "MAGNO_{0}mm".format(key)
    for wt in FilteredElementCollector(doc).OfClass(WallType):
        if wt.Name == name:
            _wt_cache[key] = wt
            return wt

    new_wt = base_wt.Duplicate(name)
    try:
        cs = new_wt.GetCompoundStructure()
        if cs is not None and cs.LayerCount >= 1:
            cs.SetLayerWidth(0, mm(key))
            new_wt.SetCompoundStructure(cs)
    except Exception as ex:
        say("  [경고] 두께 {0}mm 적용 실패 ({1}) - 기본 두께 사용".format(key, ex))
    _wt_cache[key] = new_wt
    return new_wt


def get_plan_view(level):
    for v in FilteredElementCollector(doc).OfClass(ViewPlan):
        try:
            if v.IsTemplate:
                continue
            gl = v.GenLevel
            if gl is not None and gl.Id == level.Id:
                return v
        except Exception:
            continue
    vft = None
    for t in FilteredElementCollector(doc).OfClass(ViewFamilyType):
        if t.ViewFamily == ViewFamily.FloorPlan:
            vft = t
            break
    if vft is None:
        return None
    try:
        return ViewPlan.Create(doc, vft.Id, level.Id)
    except Exception:
        return None


def first_symbol(bic):
    for s in FilteredElementCollector(doc).OfClass(FamilySymbol).OfCategory(bic):
        return s
    return None


# ------------------------------------------------------------ JSON 로드
if not os.path.exists(JSON_PATH):
    OUT = "[중단] JSON 파일을 찾을 수 없습니다:\n{0}".format(JSON_PATH)
else:
    with codecs.open(JSON_PATH, "r", "utf-8") as fp:
        data = json.load(fp)

    meta = data.get("metaData", {})
    say("=" * 58)
    say("MAGNO -> Revit   source={0}  pipeline={1}".format(
        meta.get("sourceName"), meta.get("pipeline")))
    say("reconstructionStatus = {0}".format(meta.get("reconstructionStatus")))
    say("=" * 58)

    floors = data.get("floors", [])

    # 사용자 지정 호실번호 읽기
    num_override = {}
    if ROOM_NUMBER_CSV and os.path.exists(ROOM_NUMBER_CSV):
        with codecs.open(ROOM_NUMBER_CSV, "r", "utf-8") as fp:
            for ln, raw in enumerate(fp):
                raw = raw.strip()
                if not raw or ln == 0 and raw.lower().startswith("space_id"):
                    continue
                cols = [c.strip() for c in raw.split(",")]
                if len(cols) >= 2 and cols[0]:
                    num_override[cols[0]] = (cols[1], cols[2] if len(cols) > 2 else "")
        say("호실번호 CSV 적용: {0}건".format(len(num_override)))

    # ============================================================ 1단계
    levels = {}
    if CREATE_LEVELS:
        TransactionManager.Instance.EnsureInTransaction(doc)
        for f in floors:
            label = f.get("levelLabel")
            elev  = float(f.get("elevation_mm", 0))
            name  = f.get("levelSettings", {}).get("levelName", label)
            lv, created = get_or_create_level(name, mm(elev))
            levels[label] = lv
            say("[1단계] Level {0}  EL={1:.0f}mm  {2}".format(
                label, elev, "생성" if created else "기존 재사용"))
        TransactionManager.Instance.ForceCloseTransaction()
    else:
        for f in floors:
            nm = f.get("levelSettings", {}).get("levelName", f.get("levelLabel"))
            for lv in FilteredElementCollector(doc).OfClass(Level):
                if lv.Name == nm:
                    levels[f.get("levelLabel")] = lv

    # ============================================================ 2단계
    wall_map = {}
    if CREATE_WALLS:
        base_wt = find_base_walltype()
        if base_wt is None:
            say("[2단계] 중단 - 프로젝트에 Basic 벽 타입이 없습니다")
        else:
            say("[2단계] 기준 벽 타입: {0}".format(base_wt.Name))
            TransactionManager.Instance.EnsureInTransaction(doc)
            for f in floors:
                label = f.get("levelLabel")
                lv = levels.get(label)
                if lv is None:
                    continue
                z  = lv.Elevation
                h  = mm(f.get("levelSettings", {}).get("levelHeight", 3000.0))
                ok = skip = fail = 0
                for w in f.get("elements", {}).get("walls", []):
                    try:
                        g  = w["geometry"]
                        x0, y0 = float(g["startPoint"]["x"]), float(g["startPoint"]["y"])
                        x1, y1 = float(g["endPoint"]["x"]),   float(g["endPoint"]["y"])
                        if ((x1 - x0) ** 2 + (y1 - y0) ** 2) ** 0.5 < MIN_WALL_LEN_MM:
                            skip += 1
                            continue
                        curve = Line.CreateBound(XYZ(mm(x0), mm(y0), z),
                                                 XYZ(mm(x1), mm(y1), z))
                        wt = get_walltype(w.get("thickness_mm", 200.0), base_wt)
                        wall = Wall.Create(doc, curve, wt.Id, lv.Id, h, 0.0, False, False)
                        wall_map[w["id"]] = wall
                        ok += 1
                    except Exception:
                        fail += 1
                say("[2단계] {0}  벽 생성 {1} / 건너뜀 {2} / 실패 {3}".format(
                    label, ok, skip, fail))
            TransactionManager.Instance.ForceCloseTransaction()
            say("[2단계] 생성된 벽 타입 {0}종".format(len(_wt_cache)))

    # ============================================================ 3단계
    csv_rows = []
    if CREATE_ROOMS:
        for f in floors:
            label  = f.get("levelLabel")
            lv     = levels.get(label)
            spaces = f.get("elements", {}).get("spaces", [])
            if lv is None or not spaces:
                continue

            view = get_plan_view(lv)
            if view is None:
                say("[3단계] {0}  평면뷰를 만들 수 없어 건너뜀".format(label))
                continue

            # (1) 방 경계선 — 벽 틈 때문에 Room이 안 잡히는 것을 방지
            TransactionManager.Instance.EnsureInTransaction(doc)
            sp = SketchPlane.Create(
                doc, Plane.CreateByNormalAndOrigin(XYZ.BasisZ, XYZ(0, 0, lv.Elevation)))
            made = 0
            for s in spaces:
                try:
                    pts = pts_of(s)
                    ca  = CurveArray()
                    n   = len(pts)
                    for i in range(n):
                        ax, ay = pts[i]
                        bx, by = pts[(i + 1) % n]
                        if ((bx - ax) ** 2 + (by - ay) ** 2) ** 0.5 < MIN_WALL_LEN_MM:
                            continue
                        ca.Append(Line.CreateBound(XYZ(mm(ax), mm(ay), lv.Elevation),
                                                   XYZ(mm(bx), mm(by), lv.Elevation)))
                    if ca.Size >= 3:
                        doc.Create.NewRoomBoundaryLines(sp, ca, view)
                        made += 1
                except Exception:
                    pass
            TransactionManager.Instance.ForceCloseTransaction()
            say("[3단계] {0}  방 경계선 {1}/{2}".format(label, made, len(spaces)))

            # (2) Room 배치 + 번호
            TransactionManager.Instance.EnsureInTransaction(doc)
            seq  = ROOM_NUMBER_START.get(label, DEFAULT_START)
            ok = fail = 0
            for s in spaces:
                try:
                    pts = pts_of(s)
                    ip  = interior_point(pts)
                    room = doc.Create.NewRoom(lv, UV(mm(ip[0]), mm(ip[1])))
                    if room is None:
                        fail += 1
                        continue

                    sid = s.get("id", "")
                    raw_name = s.get("name", "") or ""
                    if sid in num_override:
                        number, nm = num_override[sid]
                        if not nm:
                            nm = raw_name
                    else:
                        number = str(seq)
                        seq += 1
                        nm = raw_name

                    try:
                        room.Number = number
                    except Exception:
                        pass
                    try:
                        number = room.Number   # 번호 중복 시 Revit이 매긴 실제 값 반영
                    except Exception:
                        pass
                    try:
                        if nm and not nm.startswith("Unlabelled"):
                            room.Name = nm
                    except Exception:
                        pass

                    csv_rows.append([
                        sid, label, number,
                        (nm if nm else ""),
                        "{0:.2f}".format(float(s.get("area_m2") or 0.0)),
                        "{0:.1f}".format(ip[0]), "{0:.1f}".format(ip[1]),
                        eid_str(room.Id),
                    ])
                    ok += 1
                except Exception:
                    fail += 1
            TransactionManager.Instance.ForceCloseTransaction()
            say("[3단계] {0}  Room 배치 성공 {1} / 실패 {2}".format(label, ok, fail))

    # ============================================================ 4단계
    if CREATE_OPENINGS:
        door_sym = first_symbol(BuiltInCategory.OST_Doors)
        win_sym  = first_symbol(BuiltInCategory.OST_Windows)
        if door_sym is None and win_sym is None:
            say("[4단계] 중단 - 프로젝트에 문/창 패밀리가 로드되어 있지 않습니다")
        else:
            TransactionManager.Instance.EnsureInTransaction(doc)
            for sym in (door_sym, win_sym):
                if sym is not None and not sym.IsActive:
                    sym.Activate()
            doc.Regenerate()

            for f in floors:
                label = f.get("levelLabel")
                lv = levels.get(label)
                if lv is None:
                    continue
                el = f.get("elements", {})
                for kind, items, sym in (("문", el.get("doors", []), door_sym),
                                         ("창", el.get("windows", []), win_sym)):
                    if sym is None:
                        continue
                    ok = fail = 0
                    for o in items:
                        try:
                            host = wall_map.get(o.get("hostWallId"))
                            if host is None:
                                fail += 1
                                continue
                            lc  = host.Location.Curve
                            off = mm(o.get("offset_mm", 0.0))
                            if lc.Length <= 1e-9 or off > lc.Length:
                                fail += 1
                                continue
                            p  = lc.Evaluate(off / lc.Length, True)
                            pt = XYZ(p.X, p.Y, lv.Elevation + mm(o.get("sillHeight_mm", 0.0)))
                            doc.Create.NewFamilyInstance(
                                pt, sym, host, lv, StructuralType.NonStructural)
                            ok += 1
                        except Exception:
                            fail += 1
                    say("[4단계] {0}  {1} 배치 {2} / 실패 {3}".format(label, kind, ok, fail))
            TransactionManager.Instance.ForceCloseTransaction()

    # ========================================================== CSV 출력
    if csv_rows:
        try:
            with codecs.open(CSV_OUT, "w", "utf-8-sig") as fp:
                fp.write("space_id,level,number,name,area_m2,cx_mm,cy_mm,revit_id\n")
                for r in csv_rows:
                    fp.write(",".join('"{0}"'.format(str(c).replace('"', "'")) for c in r))
                    fp.write("\n")
            say("")
            say("호실 매핑 CSV 저장: {0}  ({1}행)".format(CSV_OUT, len(csv_rows)))
            say("-> 이 파일의 number 열을 실제 호실번호로 고친 뒤")
            say("   ROOM_NUMBER_CSV 에 경로를 지정하고 다시 실행하면 반영됩니다.")
            say("-> 같은 번호를 비콘 Minor 값으로 쓰면 사진-위치 연동이 완성됩니다.")
        except Exception as ex:
            say("[경고] CSV 저장 실패: {0}".format(ex))

    say("")
    say("powered by MAGNO")
    OUT = "\n".join(log)
