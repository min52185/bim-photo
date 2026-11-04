using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Text;
using System.Text.RegularExpressions;
using Autodesk.Revit.DB;
using Autodesk.Revit.DB.Architecture;

namespace BimPhoto.ModelPrep;

/// <summary>미리보기 표의 한 줄. 표에서 고친 값이 그대로 적용된다</summary>
public sealed class PrepRow
{
    public bool Apply { get; set; } = true;
    public string Kind { get; init; } = "";          // 세대 / 새 공간 / 공용부 / 이름 유지 / 소속 미정 / Room 없는 공간
    public string Level { get; init; } = "";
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

/// <summary>세대 타입 안의 공간 하나. 여기서 고친 값이 같은 타입 세대 전체에 들어간다 (결정 D-30)</summary>
public sealed class PrepTypePart
{
    public int Index { get; init; }
    public bool Apply { get; set; }
    public string Name { get; set; } = "";
    public string SpaceType { get; set; } = "";
    public double AreaM2 { get; init; }
    public string Note { get; init; } = "";

    public string Mark => Index < 20 ? ((char)(0x2460 + Index)).ToString() : (Index + 1).ToString();
    public string AreaText => AreaM2.ToString("0.0");

    internal PlanPoint Center { get; init; }
    internal List<PlanPoint> Outline { get; init; } = [];
    internal List<PrepRow> Rows { get; } = [];
}

/// <summary>같은 구조 세대의 묶음. 대표 세대(맨 앞 세대)의 공간을 보여준다</summary>
public sealed class PrepType
{
    public string Code { get; init; } = "";
    public bool Apply { get; set; } = true;
    public List<string> Units { get; init; } = [];
    public List<PrepTypePart> Parts { get; init; } = [];

    public string Title => $"{Code}타입 · {Units.Count}세대 · 공간 {Parts.Count}개";
    public string UnitsText => string.Join(", ", Units.Take(12)) + (Units.Count > 12 ? $" 외 {Units.Count - 12}세대" : "");
}

public sealed class PrepPlan
{
    public string SiteCode { get; set; } = "";
    public string BuildingCode { get; set; } = "";
    public string CurrentSiteCode { get; init; } = "";
    public string CurrentBuildingCode { get; init; } = "";
    public List<string> MissingParams { get; init; } = [];
    public List<string> Notices { get; } = [];

    /// <summary>적용할 모든 줄. 아래 묶음들은 이 줄을 화면에 나눠 보여준다</summary>
    public List<PrepRow> Rows { get; } = [];
    public List<PrepType> Types { get; } = [];
    public List<PrepRow> Exceptions { get; } = [];
    public List<PrepRow> Commons { get; } = [];
    public List<PrepRow> ExistingRooms { get; } = [];
    public List<PrepRow> EmptySpaces { get; } = [];
    public int PreparedCount { get; set; }

    /// <summary>표에 없는 다른 Room들이 쓰는 번호 — 새 번호와 겹치면 안 됨</summary>
    public HashSet<string> OtherNumbers { get; } = [];

    internal List<string> Log { get; } = [];
}

/// <summary>
/// 무엇을 바꿀지 계산한다. 모델은 바꾸지 않는다 — 시험은 끝나면 되돌린다.
///
/// 세대를 나누는 방법 (결정 D-13, D-22, D-30)
///   1. 세대 Room 안에 있는데 "룸 경계"가 꺼진 벽(욕실 벽 등)을 찾아 시험으로 켠다
///   2. 그 층에서 벽으로 막혔는데 Room이 없는 빈 영역마다 Room을 시험으로 넣는다
///   3. 영역의 소속을 정한다 — 나누기 전 세대 Room 안에 있었으면 그 세대, 그 밖은 문이 한 세대로만 이어질 때 그 세대,
///      여러 세대로 이어지면 소속 미정 (SpaceOwnership)
///   4. 위생기구 · 가구로 공간의 단서를 모으고, 이름을 추정한다 (UnitLayout)
///   5. 시험을 모두 되돌리고, 같은 구조 세대를 타입으로 묶어 미리보기로 보여준다. 분석 기록 파일도 남긴다
///
/// 어느 세대 소속도 아닌 영역(코어의 PD · 계단 등)은 안의 문자 · 내용물로 이름을 찾아 따로 보여준다 (결정 D-31).
/// 다른 레벨의 Room이 이미 덮고 있는 자리와, 같은 층의 다른 레벨에서 이미 찾은 자리는 뺀다 (StackedLevels)
///
/// 전체 검사는 Room의 이름과 번호를 바꾸지 않고 호 · 공간종류만 채운다. 안을 나눌 수 있는 세대는 꺼 둔 타입으로 보여주고,
/// 사람이 켠 타입만 나눈다 (결정 D-39)
/// </summary>
internal static class PrepPlanner
{
    private const double SqFtToM2 = 0.092903;
    private const double MinAreaFt2 = 1.0 / SqFtToM2;     // 1㎡보다 작은 빈 영역(샤프트 등)은 무시
    private const double LiftFt = 1.0;
    private const double DoorSideMarginFt = 0.5;
    private const double FixtureHeightFt = 10.0;          // 그 층의 기구 · 가구로 볼 높이

    // 공간의 단서가 되는 기구 · 가구
    private static readonly BuiltInCategory[] FixtureCategories =
    [
        BuiltInCategory.OST_PlumbingFixtures, BuiltInCategory.OST_Casework,
        BuiltInCategory.OST_Furniture, BuiltInCategory.OST_SpecialityEquipment, BuiltInCategory.OST_GenericModel,
    ];

    public static string LogPath { get; } = Path.Combine(
        Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData), "BimPhoto", "prep-log.txt");

    /// <summary>모델에 배치된 Room 전부</summary>
    public static List<Room> AllRooms(Document doc) =>
        new FilteredElementCollector(doc)
            .OfCategory(BuiltInCategory.OST_Rooms).WhereElementIsNotElementType()
            .OfType<Room>()
            .Where(r => r.Location is not null && r.Area > 0)
            .ToList();

    /// <param name="picked">검사할 Room</param>
    /// <param name="auto">
    /// true면 모델 전체 검사 — 이미 준비한 Room은 건너뛰고, 혼자인 구조는 예외로 꺼 둔다.
    /// false면 사람이 고른 Room이므로 모두 세대나 공용부로 다룬다
    /// </param>
    /// <param name="emptyOnly">주면 이 층들의 Room 없는 공간만 찾는다. 기존 Room과 벽은 건드리지 않는다 (결정 D-31)</param>
    public static PrepPlan Analyze(Document doc, List<Room> picked, bool auto, List<Level>? emptyOnly = null)
    {
        ProjectInfo info = doc.ProjectInformation;
        var plan = new PrepPlan
        {
            CurrentSiteCode = info.Number?.Trim() ?? "",
            CurrentBuildingCode = info.BuildingName?.Trim() ?? "",
            MissingParams = SharedParams.Missing(doc),
        };
        // 비어 있으면 미리보기에서 사람이 적는다 — 다른 현장 코드가 들어가지 않게 기본값을 두지 않는다
        plan.SiteCode = plan.CurrentSiteCode;
        plan.BuildingCode = plan.CurrentBuildingCode;

        var clock = Stopwatch.StartNew();
        var log = plan.Log;
        log.Add($"BIM 현장사진 — 모델 준비 분석 기록   {DateTime.Now:yyyy-MM-dd HH:mm:ss}");
        log.Add($"모델: {doc.PathName}");
        log.Add($"프로젝트 번호 '{plan.CurrentSiteCode}', 건물 이름 '{plan.CurrentBuildingCode}'");
        log.Add($"Room에 없는 공유 매개변수: {(plan.MissingParams.Count == 0 ? "없음" : string.Join(", ", plan.MissingParams))}");
        log.Add($"{(auto ? "모델 전체 검사" : "고른 Room")}: {picked.Count}개");

        // 이미 쓰는 번호 — 새 번호가 겹치지 않게
        var usedNumbers = new FilteredElementCollector(doc)
            .OfCategory(BuiltInCategory.OST_Rooms).WhereElementIsNotElementType()
            .OfType<Room>().Select(r => r.Number).ToHashSet();
        // Room 없는 공간으로 넣은 자리 — 가까운 레벨에서 같은 자리가 또 잡히면 한 번만 넣는다 (결정 D-31)
        var placedEmpty = new List<(double Z, List<List<PlanPoint>> Loops)>();

        if (emptyOnly is not null)
        {
            Phase phase = MainPhase(doc);
            foreach (Level level in emptyOnly.OrderBy(l => l.Elevation))
            {
                try
                {
                    SplitResult split = TrialSplit(doc, level, phase, [], log);
                    AddEmptyRows(plan, split, level, usedNumbers, placedEmpty);
                    plan.Notices.AddRange(split.Notices);
                }
                catch (Exception ex)
                {
                    plan.Notices.Add($"{level.Name}: 분석하지 못해 뺐습니다 — {ex.Message}");
                    log.Add($"[{level.Name}] 분석 실패: {ex}");
                }
            }
            return Finish(doc, plan, clock);
        }

        var rooms = picked.Where(r => r.Location is not null && r.Area > 0).ToList();
        if (rooms.Count < picked.Count)
            plan.Notices.Add($"배치되지 않았거나 면적이 0인 Room {picked.Count - rooms.Count}개는 뺐습니다");

        if (auto)
        {
            int before = rooms.Count;
            rooms = rooms.Where(r => !SpaceTypes.IsKnown(SharedParams.Get(r, SharedParams.SpaceType))).ToList();
            plan.PreparedCount = before - rooms.Count;
        }

        // Room.Name은 "이름 번호"를 합친 값이라 이름 매개변수로 판단한다
        var commons = rooms.Where(r => SpaceTypes.CommonTypeOf(NameOf(r)) is not null).ToList();
        var existing = auto ? rooms.Except(commons).Where(r => SpaceTypes.RoomTypeOf(NameOf(r)) is not null).ToList() : [];
        var units = rooms.Except(commons).Except(existing).ToList();

        var analyses = new List<UnitAnalysis>();
        foreach (var group in units.GroupBy(r => (r.LevelId.Value, PhaseOf(r).Value)).OrderBy(g => g.First().Level?.Elevation ?? 0))
        {
            Room first = group.First();
            try
            {
                SplitResult split = TrialSplit(doc, first.Level, (Phase)doc.GetElement(PhaseOf(first)), group.ToList(), log);
                foreach (Room unit in group.OrderBy(r => r.Number, StringComparer.Ordinal))
                    if (split.TryGetValue(unit.Id.Value, out var found))
                        analyses.Add(UnitAnalysis.Of(unit, found));
                plan.Notices.AddRange(split.Notices);
                AddUndecidedRows(plan, split, first.Level?.Name ?? "");
                if (auto && first.Level is { } floor)
                    AddEmptyRows(plan, split, floor, usedNumbers, placedEmpty);
                else if (split.Empty.Count > 0)
                    plan.Notices.Add($"{first.Level?.Name}: 고른 세대와 이어지지 않은 빈 영역 {split.Empty.Count}개는 건드리지 않습니다");
            }
            catch (Exception ex)
            {
                // 한 층의 문제 때문에 전체 분석이 멈추지 않게 그 층만 뺀다
                plan.Notices.Add($"{first.Level?.Name}: 분석하지 못해 뺐습니다 — {ex.Message}");
                log.Add($"[{first.Level?.Name}] 분석 실패: {ex}");
            }
        }

        // 전체 검사: 나눌 공간이 찾아진 세대만 타입으로 보여주고 꺼 둔다. 사람이 고른 Room은 바로 나눈다
        List<UnitAnalysis> splittable = auto ? analyses.Where(a => a.Split.Found.Count > 0).ToList() : analyses;
        AddTypes(plan, splittable, usedNumbers, auto);
        if (auto && plan.Types.Count > 0)
            plan.Notices.Add("안을 나눌 수 있는 세대가 있습니다. 나누려면 세대 타입을 켜세요. 켜지 않으면 Room 이름을 그대로 둡니다");

        int grouped = splittable.Count(a => a.Split.GroupIds.Count > 0);
        if (grouped > 0)
            plan.Notices.Add($"세대 {grouped}개는 모델 그룹 안에 있어 적용하면 그룹을 풉니다. 설계 원본이 아니라 사진용 복사본에서 하세요");

        foreach (Room room in commons)
        {
            string name = NameOf(room);
            string type = SpaceTypes.CommonTypeOf(name) ?? "기타";
            string current = SharedParams.Get(room, SharedParams.SpaceType);
            var row = new PrepRow
            {
                Kind = "공용부",
                Level = room.Level?.Name ?? "",
                CurrentNumber = room.Number,
                NewNumber = room.Number,
                // 영문 이름(Corridor)은 "3층 복도"처럼 한글로 바꿔 보드판 · 패널에서 읽기 쉽게
                Name = SpaceTypes.HasHangul(name) || type == "기타" ? name : $"{SpaceTypes.FloorLabel(room.Level?.Name ?? "")} {type}",
                Unit = "",
                SpaceType = SpaceTypes.IsKnown(current) ? current : type,
                AreaM2 = room.Area * SqFtToM2,
                RoomId = room.Id,
            };
            plan.Rows.Add(row);
            plan.Commons.Add(row);
        }

        // 이름이 있는 Room — 이름과 번호는 그대로 두고 호 · 공간종류만 채운다 (결정 D-39)
        foreach (Room room in auto ? existing.Concat(units) : existing)
        {
            string name = NameOf(room);
            RoomNames.Reading read = RoomNames.Read(name, room.Number);
            bool named = name.Trim().Length > 0;
            var row = new PrepRow
            {
                Apply = named,
                Kind = "이름 유지",
                Level = room.Level?.Name ?? "",
                CurrentNumber = room.Number,
                NewNumber = room.Number,
                Name = name,
                Unit = read.Unit,
                SpaceType = read.SpaceType,
                AreaM2 = room.Area * SqFtToM2,
                RoomId = room.Id,
                Note = !named ? "이름이 없습니다. 이름을 적고 켜세요"
                    : read.SpaceType == "기타" ? "공간종류를 확인하세요"
                    : read.Unit.Length == 0 && SpaceTypes.RoomTypeOf(name) is not null ? "세대 안 공간이면 호를 적으세요"
                    : "",
            };
            plan.Rows.Add(row);
            plan.ExistingRooms.Add(row);
        }

        return Finish(doc, plan, clock);
    }

    /// <summary>표에 없는 Room의 번호를 모으고 분석 기록을 남긴다</summary>
    private static PrepPlan Finish(Document doc, PrepPlan plan, Stopwatch clock)
    {
        var log = plan.Log;

        // 이름을 찾은 공간을 위로
        var empties = plan.EmptySpaces.OrderByDescending(r => r.Apply).ToList();
        plan.EmptySpaces.Clear();
        plan.EmptySpaces.AddRange(empties);

        // 모델에 원래 겹쳐 있던 번호는 적용을 막지 않고 알린다. 서버 공간 등록에서 빠지기 때문이다
        List<string> twins = plan.Rows.Where(r => r.RoomId is not null && r.NewNumber == r.CurrentNumber)
            .GroupBy(r => r.NewNumber)
            .Where(g => g.Select(r => r.RoomId!.Value).Distinct().Count() > 1)
            .Select(g => g.Key)
            .ToList();
        if (twins.Count > 0)
            plan.Notices.Add($"번호가 겹치는 Room이 있습니다 ({string.Join(", ", twins)}). 표에서 번호를 고치지 않으면 서버 공간 등록에서 빠집니다");

        var inPlan = plan.Rows.Where(r => r.RoomId is not null).Select(r => r.RoomId!.Value).ToHashSet();
        foreach (Room other in new FilteredElementCollector(doc)
                     .OfCategory(BuiltInCategory.OST_Rooms).WhereElementIsNotElementType().OfType<Room>())
        {
            if (!inPlan.Contains(other.Id.Value) && !string.IsNullOrEmpty(other.Number))
                plan.OtherNumbers.Add(other.Number);
        }

        log.Add("");
        log.Add($"[세대 타입] {plan.Types.Count}개, 예외 줄 {plan.Exceptions.Count}개, 공용부 {plan.Commons.Count}개, 이름 유지 {plan.ExistingRooms.Count}개, Room 없는 공간 {plan.EmptySpaces.Count}개(이름 찾음 {plan.EmptySpaces.Count(r => r.Apply)}), 이미 준비됨 {plan.PreparedCount}개");
        foreach (PrepType t in plan.Types)
            log.Add($"  {t.Title}: {string.Join(", ", t.Units)} — {string.Join(" / ", t.Parts.Select(p => $"{p.Name} {p.AreaText}㎡"))}");

        log.Add("");
        log.Add("[미리보기 표]");
        foreach (PrepRow r in plan.Rows)
            log.Add($"  {r.Kind} {r.CurrentNumber} → {r.NewNumber} {r.Name} / 호 {r.Unit} / {r.SpaceType} / {r.AreaText}㎡ / 벽 {r.WallIds.Count}개 / 적용 {r.Apply} / {r.Note}");
        log.Add("");
        log.Add($"분석에 걸린 시간: {clock.Elapsed.TotalSeconds:0.0}초");

        if (WriteLog(log))
            plan.Notices.Add($"분석 기록: {LogPath}");
        return plan;
    }

    /// <summary>세대 하나의 분석 결과. 세대 Room에 남는 영역과 새로 나뉜 영역을 번호 순서로 놓는다</summary>
    private sealed class UnitAnalysis
    {
        public required Room Unit { get; init; }
        public required string Code { get; init; }
        public required UnitSplit Split { get; init; }
        public required List<SpacePart> Ordered { get; init; }
        public required SpacePart Main { get; init; }
        public required Dictionary<SpacePart, FoundSpace> Found { get; init; }

        public static UnitAnalysis Of(Room unit, UnitSplit split)
        {
            string code = SharedParams.Get(unit, SharedParams.Unit);
            if (code.Length == 0)
                code = unit.Number;

            SpacePart main = PartOf(split.UnitAreaFt2, split.UnitFlags, true, split.UnitLoops);
            var found = split.Found.ToDictionary(f => PartOf(f.AreaFt2, f.Flags, f.HasDoor, f.Loops));
            List<SpacePart> ordered = UnitLayout.Ordered(found.Keys.Prepend(main));
            UnitLayout.Name(ordered);

            // 나누지 않는 세대 — 이름은 그대로 두고 번호 · 호 · 공간종류만 정리 (결정 D-39)
            if (split.Found.Count == 0)
            {
                string currentType = SharedParams.Get(unit, SharedParams.SpaceType);
                (main.Name, main.SpaceType) = (NameOf(unit),
                    SpaceTypes.IsKnown(currentType) ? currentType : SpaceTypes.TypeOf(NameOf(unit)));
                main.Note = split.InteriorWalls > 0
                    ? $"세대 안 벽 {split.InteriorWalls}개를 찾았지만 나뉜 공간이 없어 나누지 않음 — 분석 기록을 확인하세요"
                    : "나눌 빈 영역 없음 — 세대 안에 벽이 없습니다";
            }
            return new UnitAnalysis { Unit = unit, Code = code, Split = split, Ordered = ordered, Main = main, Found = found };
        }

        private static SpacePart PartOf(double areaFt2, SpaceFlags flags, bool hasDoor, List<List<PlanPoint>> loops)
        {
            List<PlanPoint> outer = PlanGeometry.Outer(loops);
            return new SpacePart
            {
                AreaM2 = areaFt2 * SqFtToM2,
                Flags = flags,
                HasDoor = hasDoor,
                Outline = outer,
                Center = PlanGeometry.Center(outer),
            };
        }
    }

    /// <summary>같은 구조 세대를 타입으로 묶고 줄을 만든다. 전체 검사에서 혼자인 구조는 예외로 꺼 둔다</summary>
    private static void AddTypes(PrepPlan plan, List<UnitAnalysis> analyses, HashSet<string> used, bool auto)
    {
        int index = 0;
        foreach (List<UnitAnalysis> group in UnitLayout.GroupTypes(analyses, a => a.Ordered))
        {
            if (auto && group.Count < 2)
            {
                List<PrepRow> rows = UnitRows(group[0], used);
                foreach (PrepRow r in rows)
                    r.Apply = false;
                plan.Rows.AddRange(rows);
                plan.Exceptions.AddRange(rows);
                continue;
            }

            UnitAnalysis sample = group[0];
            var type = new PrepType
            {
                Apply = !auto,      // 전체 검사에서는 사람이 켠 타입만 나눈다 (결정 D-39)
                Code = UnitLayout.TypeCode(index++),
                Units = group.Select(a => a.Code).ToList(),
                Parts = sample.Ordered.Select((p, i) => new PrepTypePart
                {
                    Index = i,
                    Apply = UnitLayout.ApplyByDefault(p),
                    Name = p.Name,
                    SpaceType = p.SpaceType,
                    AreaM2 = p.AreaM2,
                    Note = p.Note,
                    Center = p.Center,
                    Outline = p.Outline,
                }).ToList(),
            };
            foreach (UnitAnalysis a in group)
            {
                List<PrepRow> rows = UnitRows(a, used);
                plan.Rows.AddRange(rows);
                for (int i = 0; i < rows.Count; i++)
                    type.Parts[i].Rows.Add(rows[i]);
            }
            plan.Types.Add(type);
        }
    }

    /// <summary>세대 하나의 줄. 공간 순서(Ordered)와 같은 순서로 만든다 — 번호도 이 순서로 매긴다</summary>
    private static List<PrepRow> UnitRows(UnitAnalysis a, HashSet<string> used)
    {
        Room unit = a.Unit;
        UnitSplit split = a.Split;
        string level = unit.Level?.Name ?? "";

        if (split.Found.Count == 0)
        {
            bool alreadyNumbered = Regex.IsMatch(unit.Number, $"^{Regex.Escape(a.Code)}-\\d{{2}}$");
            string mainNumber = alreadyNumbered ? unit.Number : $"{a.Code}-01";
            used.Add(mainNumber);
            return
            [
                new PrepRow
                {
                    Kind = "세대",
                    Level = level,
                    CurrentNumber = unit.Number,
                    NewNumber = mainNumber,
                    Name = a.Main.Name,
                    Unit = a.Code,
                    SpaceType = a.Main.SpaceType,
                    AreaM2 = a.Main.AreaM2,
                    RoomId = unit.Id,
                    Note = a.Main.Note,
                },
            ];
        }

        var rows = new List<PrepRow>();
        int next = NextSuffix(used, a.Code);
        foreach (SpacePart p in a.Ordered)
        {
            string number;
            do { number = $"{a.Code}-{next++:00}"; } while (used.Contains(number));
            used.Add(number);

            if (p == a.Main)
            {
                string note = $"세대 안 벽 {split.WallsToBound.Count}개의 룸 경계를 켜고 공간 {split.Found.Count + 1}개로 나눔";
                if (split.GroupIds.Count > 0)
                    note += $" · 적용하면 이 세대의 그룹({split.GroupNames})을 풉니다";
                rows.Add(new PrepRow
                {
                    Kind = "세대",
                    Level = level,
                    CurrentNumber = unit.Number,
                    NewNumber = number,
                    Name = p.Name,
                    Unit = a.Code,
                    SpaceType = p.SpaceType,
                    AreaM2 = p.AreaM2,
                    RoomId = unit.Id,
                    WallIds = split.WallsToBound,
                    GroupIds = split.GroupIds,
                    Note = p.Note.Length > 0 ? $"{note} · {p.Note}" : note,
                });
            }
            else
            {
                FoundSpace space = a.Found[p];
                rows.Add(new PrepRow
                {
                    Apply = UnitLayout.ApplyByDefault(p),
                    Kind = "새 공간",
                    Level = level,
                    CurrentNumber = "—",
                    NewNumber = number,
                    Name = p.Name,
                    Unit = a.Code,
                    SpaceType = p.SpaceType,
                    AreaM2 = p.AreaM2,
                    CircuitPoint = space.Point,
                    LevelId = space.LevelId,
                    PhaseId = space.PhaseId,
                    UnitRoomId = unit.Id,
                    Note = p.Note,
                });
            }
        }
        return rows;
    }

    /// <summary>여러 세대로 이어져 소속을 못 정한 영역 — 꺼 두고, 사람이 호와 번호를 적으면 켠다</summary>
    private static void AddUndecidedRows(PrepPlan plan, SplitResult split, string level)
    {
        foreach (var (space, units) in split.Undecided)
        {
            var row = new PrepRow
            {
                Apply = false,
                Kind = "소속 미정",
                Level = level,
                CurrentNumber = "—",
                Name = "공간",
                SpaceType = "기타",
                AreaM2 = space.AreaFt2 * SqFtToM2,
                CircuitPoint = space.Point,
                LevelId = space.LevelId,
                PhaseId = space.PhaseId,
                Note = $"문이 {string.Join(" · ", units)}로 이어져 소속을 정하지 못했습니다. 호 · 번호를 적고 켜세요",
            };
            plan.Rows.Add(row);
            plan.Exceptions.Add(row);
        }
    }

    /// <summary>
    /// Room 없는 공간 — 아는 문자나 내용물로 이름을 찾으면 켜 두고, 나머지는 꺼 둔다 (결정 D-31).
    /// 가까운 레벨(같은 층의 다른 레벨)에서 이미 넣은 자리는 다시 넣지 않는다
    /// </summary>
    private static void AddEmptyRows(
        PrepPlan plan, SplitResult split, Level level, HashSet<string> used, List<(double Z, List<List<PlanPoint>> Loops)> placed)
    {
        double z = level.ProjectElevation;
        int twins = 0;
        foreach (var (space, texts) in split.Empty)
        {
            if (placed.Any(p => StackedLevels.Near(p.Z, z) && PlanGeometry.Contains(p.Loops, space.Point.U, space.Point.V)))
            {
                twins++;
                continue;
            }
            placed.Add((z, space.Loops));

            EmptySpaceNames.Guess? guess = EmptySpaceNames.Of(texts, space.Flags, space.AreaFt2 * SqFtToM2);
            var row = new PrepRow
            {
                Apply = guess?.Sure == true,
                Kind = "Room 없는 공간",
                Level = level.Name,
                CurrentNumber = "—",
                NewNumber = EmptySpaceNames.Number(level.Name, guess?.Key ?? "공간", used),
                Name = guess?.Name ?? "",
                SpaceType = guess?.SpaceType ?? "기타",
                AreaM2 = space.AreaFt2 * SqFtToM2,
                CircuitPoint = space.Point,
                LevelId = space.LevelId,
                PhaseId = space.PhaseId,
                Note = guess?.Note ?? "이름을 찾지 못했습니다. 이름을 적고 켜세요",
            };
            plan.Rows.Add(row);
            plan.EmptySpaces.Add(row);
        }
        if (twins > 0)
            plan.Notices.Add($"{level.Name}: 가까운 다른 레벨에서 이미 찾은 자리 {twins}개는 Room 없는 공간에서 뺐습니다");
    }

    /// <summary>Room이 가장 많은 공정. Room이 없으면 마지막 공정</summary>
    private static Phase MainPhase(Document doc)
    {
        ElementId? common = AllRooms(doc).GroupBy(r => PhaseOf(r).Value).OrderByDescending(g => g.Count())
            .Select(g => PhaseOf(g.First())).FirstOrDefault();
        return common is not null && doc.GetElement(common) is Phase phase ? phase : doc.Phases.Cast<Phase>().Last();
    }

    private static int NextSuffix(HashSet<string> used, string unitCode)
    {
        var rx = new Regex($"^{Regex.Escape(unitCode)}-(\\d{{2}})$");
        int max = used.Select(n => rx.Match(n)).Where(m => m.Success).Select(m => int.Parse(m.Groups[1].Value)).DefaultIfEmpty(0).Max();
        return max + 1;
    }

    // ---------------------------------------------------------------- 시험

    private sealed record FoundSpace(
        UV Point, double AreaFt2, SpaceFlags Flags, bool HasDoor, List<List<PlanPoint>> Loops, ElementId LevelId, ElementId PhaseId);

    /// <param name="WallsToBound">적용할 때 룸 경계를 켤 벽 (공간을 찾았을 때만)</param>
    /// <param name="InteriorWalls">세대 안에서 룸 경계가 꺼져 있던 벽 수</param>
    /// <param name="UnitAreaFt2">벽을 켠 뒤 세대 Room에 남는 면적</param>
    /// <param name="UnitLoops">벽을 켠 뒤 세대 Room의 경계</param>
    /// <param name="GroupIds">룸 경계를 켤 벽이나 세대 Room이 들어 있는 모델 그룹 — 적용 전에 이 세대만 푼다</param>
    private sealed record UnitSplit(
        List<FoundSpace> Found, List<ElementId> WallsToBound, int InteriorWalls, double UnitAreaFt2, SpaceFlags UnitFlags,
        List<List<PlanPoint>> UnitLoops, List<ElementId> GroupIds, string GroupNames);

    private sealed class SplitResult : Dictionary<long, UnitSplit>
    {
        public List<string> Notices { get; } = [];
        public List<(FoundSpace Space, List<string> Units)> Undecided { get; } = [];
        public List<(FoundSpace Space, List<string> Texts)> Empty { get; } = [];
    }

    private static SplitResult TrialSplit(Document doc, Level level, Phase phase, List<Room> units, List<string> log)
    {
        var result = new SplitResult();
        var clock = Stopwatch.StartNew();
        log.Add("");
        log.Add($"[층 {level.Name} · 공정 {phase.Name}] 세대 {units.Count}개");

        using var trial = new Transaction(doc, "BIM 현장사진 — 분석 (되돌림)");
        WarningCollector.Attach(trial, new WarningCollector());
        trial.Start();
        try
        {
            // 나누기 전 세대 경계 — 영역의 소속을 위치로 정할 때 쓴다
            var before = units.ToDictionary(u => u.Id.Value, LoopsOf);

            // 1. 세대 안에 있는데 룸 경계가 꺼진 벽 — 그 층 높이를 실제로 지나는 벽만
            double z = units.Count > 0 ? ((LocationPoint)units[0].Location).Point.Z + LiftFt : 0;
            List<Wall> candidates = units.Count == 0 ? [] : new FilteredElementCollector(doc).OfClass(typeof(Wall)).Cast<Wall>()
                .Where(w => w.get_Parameter(BuiltInParameter.WALL_ATTR_ROOM_BOUNDING) is { } rb && rb.AsInteger() != 1
                            && w.Location is LocationCurve
                            && w.get_BoundingBox(null) is { } bb && bb.Min.Z <= z && bb.Max.Z >= z)
                .ToList();
            var interior = new Dictionary<long, List<ElementId>>();
            foreach (Room unit in units)
            {
                var list = new List<ElementId>();
                foreach (Wall w in candidates)
                {
                    XYZ mid = ((LocationCurve)w.Location).Curve.Evaluate(0.5, true);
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

            // 다른 레벨의 Room — 빈 영역이 이미 그 안이면 Room 없는 공간이 아니다 (결정 D-31). 시험 Room을 넣기 전에 본다
            double floorZ = level.ProjectElevation;
            var others = AllRooms(doc)
                .Where(r => r.LevelId != level.Id && PhaseOf(r).Value == phase.Id.Value)
                .Select(r => (Room: r, Box: r.get_BoundingBox(null)))
                .Where(o => o.Box is not null)
                .ToList();
            Room? CoveredBy(UV p) => others.FirstOrDefault(o =>
                p.U >= o.Box.Min.X && p.U <= o.Box.Max.X && p.V >= o.Box.Min.Y && p.V <= o.Box.Max.Y
                && StackedLevels.ProbeZ(floorZ, o.Box.Min.Z, o.Box.Max.Z) is double z
                && o.Room.IsPointInRoom(new XYZ(p.U, p.V, z))).Room;

            // 3. 빈 영역마다 시험 Room
            var trialRooms = new Dictionary<long, (Room Room, UV Point, double Area)>();
            var covered = new Dictionary<long, Room>();
            int skipped = 0;
            foreach (PlanCircuit c in doc.get_PlanTopology(level, phase).Circuits)
            {
                if (c.IsRoomLocated || c.Area < MinAreaFt2)
                    continue;
                Room? r = null;
                try
                {
                    UV point = c.GetPointInside();
                    Room? cover = CoveredBy(point);
                    r = doc.Create.NewRoom(phase);
                    doc.Create.NewRoom(r, c);
                    trialRooms[r.Id.Value] = (r, point, c.Area);
                    if (cover is not null)
                        covered[r.Id.Value] = cover;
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

            // 나뉜 뒤의 경계 — 평면 그림과 공간 순서에 쓴다
            var regionLoops = trialRooms.ToDictionary(t => t.Key, t => LoopsOf(t.Value.Room));
            var unitLoops = units.ToDictionary(u => u.Id.Value, LoopsOf);

            // 4. 문 양쪽 Room으로 연결 관계 만들기
            var unitById = units.ToDictionary(u => u.Id.Value);
            string Label(long id) =>
                unitById.TryGetValue(id, out Room? u) ? $"세대{u.Number}"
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

                if (sides.Any(id => unitById.ContainsKey(id) || trialRooms.ContainsKey(id)))
                    log.Add($"  문 {door.Id.Value} ({door.Name}): 위치 계산 [{string.Join(", ", geometric.Select(Label))}]"
                            + $" / Revit 정보 [{string.Join(", ", reported.Select(Label))}]");

                for (int i = 0; i < sides.Count; i++)
                    for (int j = 0; j < sides.Count; j++)
                        if (i != j)
                            Link(links, sides[i], sides[j]);
            }
            log.Add($"  이 층의 문 {doorCount}개 검사");

            // 5. 공간의 단서가 되는 기구 · 가구 (시험 Room과 세대 Room 모두)
            var flags = new Dictionary<long, SpaceFlags>();
            void Mark(Element element, XYZ point, string kind, SpaceFlags found)
            {
                Room? r = doc.GetRoomAtPoint(point + new XYZ(0, 0, LiftFt), phase);
                if (r is null || !(trialRooms.ContainsKey(r.Id.Value) || unitById.ContainsKey(r.Id.Value)))
                    return;
                flags[r.Id.Value] = flags.GetValueOrDefault(r.Id.Value) | found;
                log.Add($"  기구 {element.Id.Value} in {Label(r.Id.Value)}: {kind} → {found}");
            }

            foreach (BuiltInCategory category in FixtureCategories)
            {
                foreach (Element fx in new FilteredElementCollector(doc).OfCategory(category).WhereElementIsNotElementType())
                {
                    string kind = fx is FamilyInstance fi ? $"{fi.Symbol.FamilyName} : {fi.Name}" : fx.Name;
                    SpaceFlags found = SpaceTypes.FlagsOf(kind);
                    if (found == default)
                        continue;
                    // 승강기는 여러 층을 지나므로 놓인 위치가 아니라 높이 범위로 본다
                    XYZ? p = found.Elevator ? PointThrough(fx, elevation) : (fx.Location as LocationPoint)?.Point;
                    if (p is not null && p.Z >= elevation - LiftFt && p.Z <= elevation + FixtureHeightFt)
                        Mark(fx, p, kind, found);
                }
            }
            foreach (Element stair in new FilteredElementCollector(doc)
                         .OfCategory(BuiltInCategory.OST_Stairs).WhereElementIsNotElementType())
            {
                if (PointThrough(stair, elevation) is { } p)
                    Mark(stair, p, "계단", new SpaceFlags(false, false, false, false, Stair: true));
            }

            // 6. 영역의 소속 — 위치 먼저, 그 밖은 문으로 (결정 D-30)
            var inside = new Dictionary<long, long>();
            foreach (var t in trialRooms)
            {
                XYZ point = ((LocationPoint)t.Value.Room.Location).Point;
                foreach (Room unit in units)
                {
                    if (PlanGeometry.Contains(before[unit.Id.Value], point.X, point.Y))
                    {
                        inside[t.Key] = unit.Id.Value;
                        break;
                    }
                }
            }
            SpaceOwnership.Result owned = SpaceOwnership.Resolve(trialRooms.Keys, unitById.Keys, inside, links);

            FoundSpace SpaceOf(long id) => new(
                trialRooms[id].Point, trialRooms[id].Area, flags.GetValueOrDefault(id), links.ContainsKey(id),
                regionLoops[id], level.Id, phase.Id);

            foreach (Room unit in units)
            {
                var found = owned.Owner.Where(o => o.Value == unit.Id.Value).Select(o => SpaceOf(o.Key)).ToList();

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
                    found, wallsToBound, own.Count, unit.Area, flags.GetValueOrDefault(unit.Id.Value),
                    unitLoops[unit.Id.Value], groupIds, groupNames);
                if (groupIds.Count > 0)
                    log.Add($"  세대 {unit.Number}: 모델 그룹 안에 있음 [{groupNames}] — 적용할 때 이 세대만 그룹을 풂");
                log.Add($"  세대 {unit.Number}: 소속 공간 {found.Count}개"
                        + $" [{string.Join(", ", found.Select(f => $"{f.AreaFt2 * SqFtToM2:0.0}㎡{(f.HasDoor ? "" : " 문 없음")}"))}]"
                        + $", 벽을 켠 뒤 세대 Room {unit.Area * SqFtToM2:0.0}㎡");
            }

            foreach (var (id, reached) in owned.Undecided)
                result.Undecided.Add((SpaceOf(id), reached.Select(u => $"{unitById[u].Number}호").ToList()));

            // 어느 세대 소속도 아닌 영역 — 안에 있는 문자와 함께 넘긴다 (결정 D-31). 다른 레벨 Room이 덮고 있는 곳은 뺀다
            var notes = TextsOn(doc, level);
            int coveredCount = 0;
            foreach (long id in owned.Ignored)
            {
                if (covered.TryGetValue(id, out Room? cover))
                {
                    coveredCount++;
                    log.Add($"  시험#{id}: 다른 레벨의 Room{cover.Number}({cover.Level?.Name}) 안이라 뺌");
                    continue;
                }
                result.Empty.Add((SpaceOf(id), notes.Where(t => PlanGeometry.Contains(regionLoops[id], t.X, t.Y)).Select(t => t.Text).ToList()));
            }
            if (coveredCount > 0)
                result.Notices.Add($"{level.Name}: 다른 레벨의 Room이 이미 있는 자리 {coveredCount}개는 Room 없는 공간에서 뺐습니다 (같은 계단실 · 아래층이 뚫린 곳)");
            log.Add($"  이 층 분석 {clock.Elapsed.TotalSeconds:0.0}초 — 위치로 {inside.Count}개, 소속 미정 {owned.Undecided.Count}개, 건드리지 않음 {owned.Ignored.Count}개 (다른 레벨 Room 안 {coveredCount}개)");
            return result;
        }
        finally
        {
            trial.RollBack();
        }
    }

    /// <summary>여러 층을 지나는 요소(계단 · 승강기)가 이 층을 지나면 그 층 바닥 높이의 평면 중심점</summary>
    private static XYZ? PointThrough(Element element, double elevation)
    {
        BoundingBoxXYZ? bb = element.get_BoundingBox(null);
        if (bb is null || bb.Min.Z > elevation + LiftFt || bb.Max.Z < elevation + LiftFt)
            return null;
        return new XYZ((bb.Min.X + bb.Max.X) / 2, (bb.Min.Y + bb.Max.Y) / 2, elevation);
    }

    /// <summary>그 층 평면도에 놓인 Revit 문자와 가운데 위치. 링크한 DWG 안의 글자는 읽을 수 없다</summary>
    private static List<(double X, double Y, string Text)> TextsOn(Document doc, Level level)
    {
        var list = new List<(double, double, string)>();
        foreach (TextNote note in new FilteredElementCollector(doc).OfClass(typeof(TextNote)).Cast<TextNote>())
        {
            if (doc.GetElement(note.OwnerViewId) is not ViewPlan view || view.GenLevel is not { } on || on.Id != level.Id)
                continue;
            if (note.get_BoundingBox(view) is { } bb)
                list.Add(((bb.Min.X + bb.Max.X) / 2, (bb.Min.Y + bb.Max.Y) / 2, note.Text));
        }
        return list;
    }

    /// <summary>Room 경계를 평면 좌표(ft)로. 곡선은 잘게 나눈다</summary>
    private static List<List<PlanPoint>> LoopsOf(Room room)
    {
        var loops = new List<List<PlanPoint>>();
        IList<IList<BoundarySegment>>? segments = room.GetBoundarySegments(new SpatialElementBoundaryOptions());
        if (segments is null)
            return loops;
        foreach (IList<BoundarySegment> loop in segments)
        {
            var points = new List<PlanPoint>();
            foreach (BoundarySegment segment in loop)
            {
                IList<XYZ> line = segment.GetCurve().Tessellate();
                for (int i = 0; i < line.Count - 1; i++)    // 끝점은 다음 선의 시작점과 같다
                    points.Add(new PlanPoint(line[i].X, line[i].Y));
            }
            if (points.Count >= 3)
                loops.Add(points);
        }
        return loops;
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
