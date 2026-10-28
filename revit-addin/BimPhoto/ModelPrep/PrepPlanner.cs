using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Text;
using System.Text.RegularExpressions;
using Autodesk.Revit.DB;
using Autodesk.Revit.DB.Architecture;
using Autodesk.Revit.UI;
using Autodesk.Revit.UI.Selection;

namespace BimPhoto.ModelPrep;

/// <summary>미리보기 표의 한 줄. 표에서 고친 값이 그대로 적용된다</summary>
public sealed class PrepRow
{
    public bool Apply { get; set; } = true;
    public string Kind { get; init; } = "";          // 세대 / 새 공간 / 공용부
    public string CurrentNumber { get; init; } = "";
    public string NewNumber { get; set; } = "";
    public string Name { get; set; } = "";
    public string Unit { get; set; } = "";
    public string SpaceType { get; set; } = "";
    public double AreaM2 { get; init; }
    public string Note { get; set; } = "";

    public string AreaText => AreaM2 > 0 ? AreaM2.ToString("0.0") : "";

    // 적용할 때 쓰는 값
    internal ElementId? RoomId { get; init; }          // 기존 Room
    internal UV? CircuitPoint { get; init; }           // 새 공간: 빈 영역 안쪽 점
    internal ElementId LevelId { get; init; } = ElementId.InvalidElementId;
    internal ElementId PhaseId { get; init; } = ElementId.InvalidElementId;
    internal List<ElementId> WallIds { get; init; } = [];   // 세대 줄: 룸 경계를 켤 세대 안 벽
    internal List<ElementId> GroupIds { get; init; } = [];  // 세대 줄: 적용 전에 풀어야 하는 모델 그룹
    internal ElementId? UnitRoomId { get; init; }           // 새 공간 줄: 어느 세대에서 나왔는지
}

public sealed class PrepPlan
{
    public string SiteCode { get; set; } = "";
    public string BuildingCode { get; set; } = "";
    public string CurrentSiteCode { get; init; } = "";
    public string CurrentBuildingCode { get; init; } = "";
    public List<string> MissingParams { get; init; } = [];
    public List<PrepRow> Rows { get; } = [];
    public List<string> Notices { get; } = [];

    /// <summary>표에 없는 다른 Room들이 쓰는 번호 — 새 번호와 겹치면 안 됨</summary>
    public HashSet<string> OtherNumbers { get; } = [];

    internal List<string> Log { get; } = [];
}

/// <summary>
/// 무엇을 바꿀지 계산한다. 모델은 바꾸지 않는다 — 시험은 끝나면 되돌린다.
///
/// 세대를 나누는 방법 (결정 D-13 "문 기준", D-22)
///   1. 세대 Room 안에 있는데 "룸 경계"가 꺼진 벽(욕실 벽 등)을 찾아 시험으로 켠다
///   2. 그 층에서 벽으로 막혔는데 Room이 없는 빈 영역마다 Room을 시험으로 넣는다
///   3. 문 양쪽에 어떤 Room이 있는지 보고(위치 계산 + Revit의 문 양쪽 방 정보),
///      세대 Room에서 문으로 이어지는 빈 영역을 그 세대 소속으로 본다
///   4. 위생기구(변기 · 세면대 등)가 있는 영역은 화장실로 추정한다
///   5. 시험을 모두 되돌리고, 결과를 미리보기 표와 분석 기록 파일로 남긴다
/// </summary>
internal static class PrepPlanner
{
    private const double SqFtToM2 = 0.092903;
    private const double MinAreaFt2 = 1.0 / SqFtToM2;     // 1㎡보다 작은 빈 영역(샤프트 등)은 무시
    private const double LiftFt = 1.0;
    private const double DoorSideMarginFt = 0.5;

    // 욕실을 알려주는 위생기구. 주방 싱크대 · 식기세척기도 위생기구라서 이름으로 가른다
    private static readonly Regex BathroomFixture =
        new("toilet|water ?closet|\\bwc\\b|urinal|bath|tub|shower|변기|욕조|샤워", RegexOptions.IgnoreCase);

    public static string LogPath { get; } = Path.Combine(
        Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData), "BimPhoto", "prep-log.txt");

    /// <summary>선택한 요소가 있으면 그걸로, 없으면 찍게 해서 Room을 고른다</summary>
    public static List<Room> PickRooms(UIDocument uidoc)
    {
        Document doc = uidoc.Document;
        var selected = uidoc.Selection.GetElementIds();
        if (selected.Count > 0)
            return RoomResolver.RoomsFromSelection(doc, selected);

        try
        {
            IList<Reference> picks = uidoc.Selection.PickObjects(
                ObjectType.PointOnElement,
                "나눌 세대와 공용부의 안쪽 바닥을 하나씩 클릭하고, 위쪽의 [완료]를 누르세요");
            return picks
                .Select(p => RoomResolver.FromPoint(doc, p.GlobalPoint, "").Room)
                .OfType<Room>()
                .GroupBy(r => r.Id.Value)
                .Select(g => g.First())
                .ToList();
        }
        catch (Autodesk.Revit.Exceptions.OperationCanceledException)
        {
            return [];
        }
    }

    public static PrepPlan Analyze(Document doc, List<Room> picked)
    {
        ProjectInfo info = doc.ProjectInformation;
        var plan = new PrepPlan
        {
            CurrentSiteCode = info.Number?.Trim() ?? "",
            CurrentBuildingCode = info.BuildingName?.Trim() ?? "",
            MissingParams = SharedParams.Missing(doc),
        };
        plan.SiteCode = plan.CurrentSiteCode.Length > 0 ? plan.CurrentSiteCode : "SNOWDON";
        plan.BuildingCode = plan.CurrentBuildingCode.Length > 0 ? plan.CurrentBuildingCode : "101";

        var log = plan.Log;
        log.Add($"BIM 현장사진 — 모델 준비 분석 기록   {DateTime.Now:yyyy-MM-dd HH:mm:ss}");
        log.Add($"모델: {doc.PathName}");
        log.Add($"프로젝트 번호 '{plan.CurrentSiteCode}', 건물 이름 '{plan.CurrentBuildingCode}'");
        log.Add($"Room에 없는 공유 매개변수: {(plan.MissingParams.Count == 0 ? "없음" : string.Join(", ", plan.MissingParams))}");
        log.Add($"고른 Room: {string.Join(", ", picked.Select(r => $"{r.Number} {NameOf(r)} (id {r.Id.Value})"))}");

        var rooms = picked.Where(r => r.Location is not null && r.Area > 0).ToList();
        if (rooms.Count < picked.Count)
            plan.Notices.Add($"배치되지 않았거나 면적이 0인 Room {picked.Count - rooms.Count}개는 뺐습니다");

        // Room.Name은 "이름 번호"를 합친 값이라 이름 매개변수로 판단한다
        var units = rooms.Where(r => SpaceTypes.CommonTypeOf(NameOf(r)) is null).ToList();
        var commons = rooms.Except(units).ToList();

        // 이미 쓰는 번호 — 새 번호가 겹치지 않게
        var usedNumbers = new FilteredElementCollector(doc)
            .OfCategory(BuiltInCategory.OST_Rooms).WhereElementIsNotElementType()
            .Cast<Room>().Select(r => r.Number).ToHashSet();

        foreach (var group in units.GroupBy(r => (r.LevelId.Value, PhaseOf(r).Value)))
        {
            Room first = group.First();
            var split = TrialSplit(doc, first.Level, (Phase)doc.GetElement(PhaseOf(first)), group.ToList(), log);
            foreach (Room unit in group)
            {
                UnitSplit s = split.TryGetValue(unit.Id.Value, out var found)
                    ? found
                    : new UnitSplit([], [], 0, unit.Area, false, [], "");
                AddUnitRows(plan, unit, s, usedNumbers);
            }
            plan.Notices.AddRange(split.Notices);
        }

        var grouped = plan.Rows.Where(r => r.GroupIds.Count > 0).Select(r => $"{r.Unit}호").ToList();
        if (grouped.Count > 0)
            plan.Notices.Add($"{string.Join(" · ", grouped)}는 모델 그룹 안에 있어, 적용하면 이 세대만 그룹을 풉니다 (같은 그룹의 다른 세대는 그대로). "
                             + "원하지 않으면 그 세대의 '새 공간' 줄 체크를 끄세요");

        foreach (Room room in commons)
        {
            string name = NameOf(room);
            string type = SpaceTypes.CommonTypeOf(name) ?? "기타";
            string current = SharedParams.Get(room, SharedParams.SpaceType);
            plan.Rows.Add(new PrepRow
            {
                Kind = "공용부",
                CurrentNumber = room.Number,
                NewNumber = room.Number,
                // 영문 이름(Corridor)은 "3층 복도"처럼 한글로 바꿔 보드판 · 패널에서 읽기 쉽게
                Name = SpaceTypes.HasHangul(name) ? name : $"{SpaceTypes.FloorLabel(room.Level?.Name ?? "")} {type}",
                Unit = "",
                SpaceType = SpaceTypes.IsKnown(current) ? current : type,
                AreaM2 = room.Area * SqFtToM2,
                RoomId = room.Id,
            });
        }

        var inPlan = plan.Rows.Where(r => r.RoomId is not null).Select(r => r.RoomId!.Value).ToHashSet();
        foreach (Room other in new FilteredElementCollector(doc)
                     .OfCategory(BuiltInCategory.OST_Rooms).WhereElementIsNotElementType().Cast<Room>())
        {
            if (!inPlan.Contains(other.Id.Value) && !string.IsNullOrEmpty(other.Number))
                plan.OtherNumbers.Add(other.Number);
        }

        log.Add("");
        log.Add("[미리보기 표]");
        foreach (PrepRow r in plan.Rows)
            log.Add($"  {r.Kind} {r.CurrentNumber} → {r.NewNumber} {r.Name} / 호 {r.Unit} / {r.SpaceType} / {r.AreaText}㎡ / 벽 {r.WallIds.Count}개 / {r.Note}");

        if (WriteLog(log))
            plan.Notices.Add($"분석 기록: {LogPath}");
        return plan;
    }

    private sealed record Part(FoundSpace? Space, double AreaFt2, bool HasFixture);

    private static void AddUnitRows(PrepPlan plan, Room unit, UnitSplit split, HashSet<string> used)
    {
        string unitCode = SharedParams.Get(unit, SharedParams.Unit);
        if (unitCode.Length == 0)
            unitCode = unit.Number;
        string currentType = SharedParams.Get(unit, SharedParams.SpaceType);

        // 나누지 않는 경우 — 번호 · 호 · 공간종류만 정리
        if (split.Found.Count == 0)
        {
            bool alreadyNumbered = Regex.IsMatch(unit.Number, $"^{Regex.Escape(unitCode)}-\\d{{2}}$");
            string mainNumber = alreadyNumbered ? unit.Number : $"{unitCode}-01";
            used.Add(mainNumber);
            plan.Rows.Add(new PrepRow
            {
                Kind = "세대",
                CurrentNumber = unit.Number,
                NewNumber = mainNumber,
                Name = SpaceTypes.IsKnown(currentType) ? NameOf(unit) : "거실",
                Unit = unitCode,
                SpaceType = SpaceTypes.IsKnown(currentType) ? currentType : "거실",
                AreaM2 = unit.Area * SqFtToM2,
                RoomId = unit.Id,
                Note = split.InteriorWalls > 0
                    ? $"세대 안 벽 {split.InteriorWalls}개를 찾았지만 문으로 이어진 공간이 없어 나누지 않음 — 분석 기록을 확인하세요"
                    : "나눌 빈 영역 없음 — 세대 안에 벽이 없습니다",
            });
            return;
        }

        // 나누는 경우 — 기존 Room(나눈 뒤 남는 영역)과 새 공간에 역할을 정한다
        //   가장 넓은 곳이 거실(주방 싱크대가 있어도), 변기 · 욕조 · 샤워가 있으면 욕실, 나머지는 사람이 확인
        var parts = new List<Part> { new(null, split.UnitAreaFt2, split.UnitHasFixture) };
        parts.AddRange(split.Found.Select(f => new Part(f, f.AreaFt2, f.HasFixture)));
        Part living = parts.OrderByDescending(p => p.AreaFt2).First();

        var ordered = new List<Part> { living };
        ordered.AddRange(parts.Where(p => p != living && p.HasFixture).OrderByDescending(p => p.AreaFt2));
        ordered.AddRange(parts.Where(p => p != living && !p.HasFixture).OrderByDescending(p => p.AreaFt2));

        int bathrooms = parts.Count(p => p != living && p.HasFixture), bathNo = 0;
        int next = NextSuffix(used, unitCode);
        foreach (Part p in ordered)
        {
            string number;
            do { number = $"{unitCode}-{next++:00}"; } while (used.Contains(number));
            used.Add(number);

            (string name, string type, string note) =
                p == living ? ("거실", "거실", "")
                : p.HasFixture ? (bathrooms > 1 ? $"욕실{++bathNo}" : "욕실", "화장실", "변기 · 욕조 · 샤워가 있어 화장실로 추정")
                : ("공간", "기타", "이름 · 공간종류를 확인하세요");

            if (p.Space is null)
            {
                string split1 = $"세대 안 벽 {split.WallsToBound.Count}개의 룸 경계를 켜고 공간 {split.Found.Count + 1}개로 나눔";
                if (split.GroupIds.Count > 0)
                    split1 += $" · 적용하면 이 세대의 그룹({split.GroupNames})을 풉니다";
                plan.Rows.Add(new PrepRow
                {
                    Kind = "세대",
                    CurrentNumber = unit.Number,
                    NewNumber = number,
                    Name = name,
                    Unit = unitCode,
                    SpaceType = type,
                    AreaM2 = p.AreaFt2 * SqFtToM2,
                    RoomId = unit.Id,
                    WallIds = split.WallsToBound,
                    GroupIds = split.GroupIds,
                    Note = note.Length > 0 ? $"{split1} · {note}" : split1,
                });
            }
            else
            {
                plan.Rows.Add(new PrepRow
                {
                    Kind = "새 공간",
                    CurrentNumber = "—",
                    NewNumber = number,
                    Name = name,
                    Unit = unitCode,
                    SpaceType = type,
                    AreaM2 = p.AreaFt2 * SqFtToM2,
                    CircuitPoint = p.Space.Point,
                    LevelId = p.Space.LevelId,
                    PhaseId = p.Space.PhaseId,
                    UnitRoomId = unit.Id,
                    Note = note,
                    Apply = p.AreaFt2 * SqFtToM2 >= 1.5,   // 아주 작은 영역은 기본으로 빼 둠
                });
            }
        }
    }

    private static int NextSuffix(HashSet<string> used, string unitCode)
    {
        var rx = new Regex($"^{Regex.Escape(unitCode)}-(\\d{{2}})$");
        int max = used.Select(n => rx.Match(n)).Where(m => m.Success).Select(m => int.Parse(m.Groups[1].Value)).DefaultIfEmpty(0).Max();
        return max + 1;
    }

    // ---------------------------------------------------------------- 시험

    private sealed record FoundSpace(UV Point, double AreaFt2, bool HasFixture, ElementId LevelId, ElementId PhaseId);

    /// <param name="WallsToBound">적용할 때 룸 경계를 켤 벽 (공간을 찾았을 때만)</param>
    /// <param name="InteriorWalls">세대 안에서 룸 경계가 꺼져 있던 벽 수</param>
    /// <param name="UnitAreaFt2">벽을 켠 뒤 세대 Room에 남는 면적</param>
    /// <param name="GroupIds">룸 경계를 켤 벽이나 세대 Room이 들어 있는 모델 그룹 — 적용 전에 이 세대만 푼다</param>
    private sealed record UnitSplit(
        List<FoundSpace> Found, List<ElementId> WallsToBound, int InteriorWalls, double UnitAreaFt2, bool UnitHasFixture,
        List<ElementId> GroupIds, string GroupNames);

    private sealed class SplitResult : Dictionary<long, UnitSplit>
    {
        public List<string> Notices { get; } = [];
    }

    private static SplitResult TrialSplit(Document doc, Level level, Phase phase, List<Room> units, List<string> log)
    {
        var result = new SplitResult();
        log.Add("");
        log.Add($"[층 {level.Name} · 공정 {phase.Name}] 세대 {units.Count}개");

        using var trial = new Transaction(doc, "BIM 현장사진 — 분석 (되돌림)");
        WarningCollector.Attach(trial, new WarningCollector());
        trial.Start();
        try
        {
            // 1. 세대 안에 있는데 룸 경계가 꺼진 벽 — 그 층 높이를 실제로 지나는 벽만
            var walls = new FilteredElementCollector(doc).OfClass(typeof(Wall)).Cast<Wall>().ToList();
            var interior = new Dictionary<long, List<ElementId>>();
            foreach (Room unit in units)
            {
                double z = ((LocationPoint)unit.Location).Point.Z + LiftFt;
                var list = new List<ElementId>();
                foreach (Wall w in walls)
                {
                    Parameter? rb = w.get_Parameter(BuiltInParameter.WALL_ATTR_ROOM_BOUNDING);
                    if (rb is null || rb.AsInteger() == 1 || w.Location is not LocationCurve lc)
                        continue;
                    BoundingBoxXYZ? bb = w.get_BoundingBox(null);
                    if (bb is null || bb.Min.Z > z || bb.Max.Z < z)
                        continue;
                    XYZ mid = lc.Curve.Evaluate(0.5, true);
                    if (unit.IsPointInRoom(new XYZ(mid.X, mid.Y, z)))
                        list.Add(w.Id);
                }
                interior[unit.Id.Value] = list;
                log.Add($"  세대 {unit.Number} ({NameOf(unit)}, {unit.Area * SqFtToM2:0.0}㎡, id {unit.Id.Value})"
                        + $" — 룸 경계가 꺼진 세대 안 벽 {list.Count}개 [{string.Join(", ", list.Select(i => i.Value))}]");
            }

            // 2. 그 벽들의 룸 경계를 시험으로 켠다
            var turnedOn = new HashSet<long>();
            foreach (ElementId id in interior.Values.SelectMany(v => v))
            {
                Parameter p = doc.GetElement(id).get_Parameter(BuiltInParameter.WALL_ATTR_ROOM_BOUNDING);
                if (p.IsReadOnly)
                {
                    log.Add($"  벽 {id.Value}: 룸 경계를 바꿀 수 없음 (읽기 전용 — 그룹 안의 벽일 수 있음)");
                    continue;
                }
                try
                {
                    p.Set(1);
                    turnedOn.Add(id.Value);
                }
                catch (Exception ex)
                {
                    log.Add($"  벽 {id.Value}: 룸 경계 켜기 실패 — {ex.Message}");
                }
            }
            if (turnedOn.Count > 0)
                doc.Regenerate();

            // 3. 빈 영역마다 시험 Room
            var trialRooms = new Dictionary<long, (Room Room, UV Point, double Area)>();
            int skipped = 0;
            foreach (PlanCircuit c in doc.get_PlanTopology(level, phase).Circuits)
            {
                if (c.IsRoomLocated || c.Area < MinAreaFt2)
                    continue;
                Room? r = null;
                try
                {
                    UV point = c.GetPointInside();
                    r = doc.Create.NewRoom(phase);
                    doc.Create.NewRoom(r, c);
                    trialRooms[r.Id.Value] = (r, point, c.Area);
                }
                catch (Autodesk.Revit.Exceptions.ApplicationException)
                {
                    // 모양이 이상한 영역 하나 때문에 분석 전체가 멈추지 않게 건너뛴다
                    if (r is not null && r.IsValidObject)
                        doc.Delete(r.Id);
                    skipped++;
                }
            }
            if (skipped > 0)
                result.Notices.Add($"{level.Name}: Room을 넣을 수 없는 빈 영역 {skipped}개는 건너뛰었습니다");
            log.Add($"  빈 영역 {trialRooms.Count}개에 시험 Room (건너뜀 {skipped})");
            foreach (var t in trialRooms)
                log.Add($"    시험#{t.Key}: {t.Value.Area * SqFtToM2:0.0}㎡, 안쪽 점 ({t.Value.Point.U:0.0}, {t.Value.Point.V:0.0})");
            doc.Regenerate();

            // 4. 문 양쪽 Room으로 연결 관계 만들기
            var unitIds = units.Select(u => u.Id.Value).ToHashSet();
            string Label(long id) =>
                unitIds.Contains(id) ? $"세대{units.First(u => u.Id.Value == id).Number}"
                : trialRooms.ContainsKey(id) ? $"시험#{id}"
                : doc.GetElement(new ElementId(id)) is Room other ? $"Room{other.Number}" : $"#{id}";

            var links = new Dictionary<long, HashSet<long>>();
            double elevation = level.ProjectElevation;
            int doorCount = 0;
            foreach (FamilyInstance door in new FilteredElementCollector(doc)
                         .OfCategory(BuiltInCategory.OST_Doors).OfClass(typeof(FamilyInstance))
                         .Cast<FamilyInstance>()
                         .Where(d => d.LevelId == level.Id
                                     || (d.Location is LocationPoint lp && Math.Abs(lp.Point.Z - elevation) < 2.0)))
            {
                doorCount++;
                List<long> geometric = DoorSides(doc, door, phase);
                List<long> reported = new[] { SafeRoom(() => door.get_FromRoom(phase)), SafeRoom(() => door.get_ToRoom(phase)) }
                    .OfType<Room>().Select(r => r.Id.Value).ToList();
                var sides = geometric.Union(reported).Distinct().ToList();

                if (sides.Any(id => unitIds.Contains(id) || trialRooms.ContainsKey(id)))
                    log.Add($"  문 {door.Id.Value} ({door.Name}): 위치 계산 [{string.Join(", ", geometric.Select(Label))}]"
                            + $" / Revit 정보 [{string.Join(", ", reported.Select(Label))}]");

                for (int i = 0; i < sides.Count; i++)
                    for (int j = 0; j < sides.Count; j++)
                        if (i != j)
                            Link(links, sides[i], sides[j]);
            }
            log.Add($"  이 층의 문 {doorCount}개 검사");

            // 5. 욕실 기구(변기 · 욕조 · 샤워)가 있는 Room (시험 Room과 세대 Room 모두)
            var withFixture = new HashSet<long>();
            foreach (Element fx in new FilteredElementCollector(doc)
                         .OfCategory(BuiltInCategory.OST_PlumbingFixtures).WhereElementIsNotElementType())
            {
                XYZ? p = (fx.Location as LocationPoint)?.Point;
                if (p is null)
                    continue;
                Room? r = doc.GetRoomAtPoint(p + new XYZ(0, 0, LiftFt), phase);
                if (r is null || !(trialRooms.ContainsKey(r.Id.Value) || unitIds.Contains(r.Id.Value)))
                    continue;
                string kind = fx is FamilyInstance fi ? $"{fi.Symbol.FamilyName} : {fi.Name}" : fx.Name;
                bool bath = BathroomFixture.IsMatch(kind);
                if (bath)
                    withFixture.Add(r.Id.Value);
                log.Add($"  위생기구 {fx.Id.Value} in {Label(r.Id.Value)}: {kind}{(bath ? "  → 욕실 기구" : "")}");
            }

            // 6. 세대 Room에서 문으로 이어진 시험 Room 모으기 (시험 Room끼리 이어진 것도)
            var claimed = new HashSet<long>();
            foreach (Room unit in units)
            {
                var found = new List<FoundSpace>();
                var queue = new Queue<long>([unit.Id.Value]);
                var seen = new HashSet<long> { unit.Id.Value };
                while (queue.Count > 0)
                {
                    long cur = queue.Dequeue();
                    if (!links.TryGetValue(cur, out var next))
                        continue;
                    foreach (long n in next)
                    {
                        if (!seen.Add(n) || !trialRooms.TryGetValue(n, out var t) || !claimed.Add(n))
                            continue;
                        found.Add(new FoundSpace(t.Point, t.Area, withFixture.Contains(n), level.Id, phase.Id));
                        queue.Enqueue(n);
                    }
                }

                var own = interior[unit.Id.Value];
                List<ElementId> wallsToBound = found.Count > 0 ? own.Where(id => turnedOn.Contains(id.Value)).ToList() : [];

                // 그룹 안의 벽 · Room은 그룹을 풀어야 바꿀 수 있다 (안 풀면 적용할 때 Revit 확인창이 뜸)
                List<ElementId> groupIds = wallsToBound.Select(id => doc.GetElement(id).GroupId)
                    .Append(unit.GroupId)
                    .Where(g => g != ElementId.InvalidElementId)
                    .Distinct()
                    .ToList();
                string groupNames = string.Join(", ", groupIds.Select(g => doc.GetElement(g)?.Name ?? $"#{g.Value}"));
                if (found.Count == 0)
                    groupIds = [];

                result[unit.Id.Value] = new UnitSplit(
                    found, wallsToBound, own.Count, unit.Area, withFixture.Contains(unit.Id.Value), groupIds, groupNames);
                if (groupIds.Count > 0)
                    log.Add($"  세대 {unit.Number}: 모델 그룹 안에 있음 [{groupNames}] — 적용할 때 이 세대만 그룹을 풂");
                log.Add($"  세대 {unit.Number}: 문으로 이어진 공간 {found.Count}개"
                        + $" [{string.Join(", ", found.Select(f => $"{f.AreaFt2 * SqFtToM2:0.0}㎡{(f.HasFixture ? " 위생기구" : "")}"))}]"
                        + $", 벽을 켠 뒤 세대 Room {unit.Area * SqFtToM2:0.0}㎡{(withFixture.Contains(unit.Id.Value) ? " 위생기구" : "")}");
            }

            int ignored = trialRooms.Count - claimed.Count;
            if (ignored > 0)
                result.Notices.Add($"{level.Name}: 고른 세대와 문으로 이어지지 않은 빈 영역 {ignored}개는 건드리지 않습니다");
            return result;
        }
        finally
        {
            trial.RollBack();
        }
    }

    private static Room? SafeRoom(Func<Room?> get)
    {
        try
        {
            return get();
        }
        catch
        {
            return null;
        }
    }

    private static void Link(Dictionary<long, HashSet<long>> links, long a, long b)
    {
        if (!links.TryGetValue(a, out var set))
            links[a] = set = [];
        set.Add(b);
    }

    /// <summary>문 앞뒤로 (벽 두께/2 + 여유)만큼 떨어진 두 점의 Room</summary>
    private static List<long> DoorSides(Document doc, FamilyInstance door, Phase phase)
    {
        if (door.Location is not LocationPoint lp)
            return [];
        XYZ facing = door.FacingOrientation;
        if (facing.IsZeroLength())
            return [];
        double offset = ((door.Host as Wall)?.Width ?? 0.5) / 2 + DoorSideMarginFt;
        XYZ basePoint = lp.Point + new XYZ(0, 0, LiftFt);

        return new[] { basePoint + facing * offset, basePoint - facing * offset }
            .Select(p => doc.GetRoomAtPoint(p, phase))
            .OfType<Room>()
            .Select(r => r.Id.Value)
            .Distinct()
            .ToList();
    }

    private static bool WriteLog(List<string> lines)
    {
        try
        {
            Directory.CreateDirectory(Path.GetDirectoryName(LogPath)!);
            File.WriteAllLines(LogPath, lines, new UTF8Encoding(false));
            return true;
        }
        catch
        {
            return false;   // 기록을 못 남겨도 모델 준비는 계속한다
        }
    }

    internal static ElementId PhaseOf(Room room) =>
        room.get_Parameter(BuiltInParameter.ROOM_PHASE)?.AsElementId() ?? ElementId.InvalidElementId;

    internal static string NameOf(Room room) =>
        room.get_Parameter(BuiltInParameter.ROOM_NAME)?.AsString() ?? "";
}
