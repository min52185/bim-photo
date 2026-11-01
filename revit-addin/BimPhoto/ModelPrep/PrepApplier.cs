using System;
using System.Collections.Generic;
using System.Linq;
using System.Text;
using Autodesk.Revit.ApplicationServices;
using Autodesk.Revit.DB;
using Autodesk.Revit.DB.Architecture;

namespace BimPhoto.ModelPrep;

/// <summary>
/// 미리보기에서 확인한 내용을 모델에 적용한다 (결정 D-22).
/// 세 단계를 TransactionGroup 하나로 묶어 Ctrl+Z 한 번에 모두 되돌릴 수 있게 하고,
/// 중간에 실패하면 전부 되돌린다.
/// </summary>
internal static class PrepApplier
{
    public static PrepReport Apply(Application app, Document doc, PrepPlan plan)
    {
        var report = new PrepReport { SiteCode = plan.SiteCode, BuildingCode = plan.BuildingCode };
        using var group = new TransactionGroup(doc, "BIM 현장사진 — 모델 준비");
        group.Start();
        try
        {
            Run(doc, "프로젝트 정보", report, () =>
            {
                ProjectInfo info = doc.ProjectInformation;
                if (info.Number != plan.SiteCode || info.BuildingName != plan.BuildingCode)
                {
                    info.Number = plan.SiteCode;
                    info.BuildingName = plan.BuildingCode;
                    report.ProjectInfoChanged = true;
                }
            });
            Run(doc, "공유 매개변수", report, () => report.ParamsAdded = SharedParams.EnsureBound(app, doc));
            Run(doc, "세대 안 벽 룸 경계", report, () => BoundInteriorWalls(doc, plan, report));
            Run(doc, "공간 나누기 · 정리", report, () => ApplyRows(doc, plan, report));
            group.Assimilate();
        }
        catch
        {
            group.RollBack();
            throw;
        }
        return report;
    }

    private static void Run(Document doc, string name, PrepReport report, Action body)
    {
        using var t = new Transaction(doc, name);
        var warnings = new WarningCollector();
        WarningCollector.Attach(t, warnings);
        t.Start();
        body();
        if (t.Commit() != TransactionStatus.Committed)
            throw new InvalidOperationException($"'{name}' 단계를 저장하지 못했습니다");
        report.Warnings.AddRange(warnings.Messages);
    }

    /// <summary>
    /// 새 공간을 하나라도 적용하는 세대는, 분석 때 켜 봤던 세대 안 벽의 룸 경계를 켠다.
    /// 분석 때와 같은 벽을 켜야 빈 영역이 분석 때와 똑같이 생긴다.
    /// 벽이 모델 그룹 안에 있으면 미리보기에서 알린 대로 이 세대의 그룹만 먼저 푼다
    /// (그냥 바꾸면 Revit이 "그룹 편집 모드에서만 허용" 확인창을 띄운다).
    /// </summary>
    private static void BoundInteriorWalls(Document doc, PrepPlan plan, PrepReport report)
    {
        var unitsWithNewSpaces = plan.Rows
            .Where(r => r.Apply && r.UnitRoomId is not null)
            .Select(r => r.UnitRoomId!.Value)
            .ToHashSet();

        foreach (PrepRow unitRow in plan.Rows.Where(r => r.RoomId is not null && r.WallIds.Count > 0
                                                         && unitsWithNewSpaces.Contains(r.RoomId!.Value)))
        {
            foreach (ElementId gid in unitRow.GroupIds)
            {
                if (doc.GetElement(gid) is Group group)
                {
                    group.UngroupMembers();
                    report.GroupsUngrouped++;
                }
            }

            foreach (ElementId id in unitRow.WallIds)
            {
                Parameter? p = doc.GetElement(id)?.get_Parameter(BuiltInParameter.WALL_ATTR_ROOM_BOUNDING);
                if (p is null || p.IsReadOnly || p.AsInteger() == 1)
                    continue;
                p.Set(1);
                report.WallsBound++;
            }
        }
    }

    private static void ApplyRows(Document doc, PrepPlan plan, PrepReport report)
    {
        var circuits = new Dictionary<(long, long), List<PlanCircuit>>();

        // 새 공간에도 이름표를 붙인다 — 원래 세대 Room에 이름표가 있던 뷰에, 같은 이름표 유형으로
        var tagViews = new FilteredElementCollector(doc)
            .OfCategory(BuiltInCategory.OST_RoomTags).WhereElementIsNotElementType()
            .OfType<RoomTag>()   // 이 범주에는 진짜 이름표가 아닌 패밀리 인스턴스도 섞여 있을 수 있다
            .Where(t => t.Room is not null)
            .GroupBy(t => t.Room.Id.Value)
            .ToDictionary(g => g.Key, g => g.Select(t => (View: t.OwnerViewId, Type: t.GetTypeId())).Distinct().ToList());
        foreach (PrepRow row in plan.Rows.Where(r => r.Apply))
        {
            try
            {
                bool isNew = row.RoomId is null;
                Room room = isNew ? CreateRoom(doc, row, circuits) : (Room)doc.GetElement(row.RoomId);

                if (room.Number != row.NewNumber)
                    room.Number = row.NewNumber;
                room.get_Parameter(BuiltInParameter.ROOM_NAME).Set(row.Name);
                SharedParams.Set(room, SharedParams.Unit, row.Unit);
                SharedParams.Set(room, SharedParams.SpaceType, row.SpaceType);
                // 동은 비워 둔다 — 프로젝트 정보의 건물 이름이 쓰인다. 이미 적혀 있으면 그대로 둔다

                if (isNew) report.RoomsCreated++;
                else report.RoomsUpdated++;

                if (isNew && row.UnitRoomId is not null && tagViews.TryGetValue(row.UnitRoomId.Value, out var views))
                    report.TagsAdded += AddTags(doc, room, views);
            }
            catch (Exception ex)
            {
                report.Failed.Add($"{row.NewNumber} {row.Name}: {ex.Message}");
            }
        }
    }

    private static int AddTags(Document doc, Room room, List<(ElementId View, ElementId Type)> views)
    {
        if (room.Location is not LocationPoint lp)
            return 0;
        int count = 0;
        foreach (var (viewId, typeId) in views)
        {
            try
            {
                RoomTag tag = doc.Create.NewRoomTag(new LinkElementId(room.Id), new UV(lp.Point.X, lp.Point.Y), viewId);
                if (typeId != ElementId.InvalidElementId && tag.GetTypeId() != typeId)
                    tag.ChangeTypeId(typeId);
                count++;
            }
            catch (Autodesk.Revit.Exceptions.ApplicationException)
            {
                // 이름표를 둘 수 없는 뷰(단면 등)는 건너뛴다 — Room 자체는 이미 만들어짐
            }
        }
        return count;
    }

    /// <summary>분석 때 찾은 빈 영역(안쪽 점으로 식별)에 Room을 만든다</summary>
    private static Room CreateRoom(Document doc, PrepRow row, Dictionary<(long, long), List<PlanCircuit>> cache)
    {
        var key = (row.LevelId.Value, row.PhaseId.Value);
        var phase = (Phase)doc.GetElement(row.PhaseId);
        if (!cache.TryGetValue(key, out var list))
        {
            var level = (Level)doc.GetElement(row.LevelId);
            list = doc.get_PlanTopology(level, phase).Circuits.Cast<PlanCircuit>().Where(c => !c.IsRoomLocated).ToList();
            cache[key] = list;
        }

        // 분석 때와 같은 벽을 켰으므로 같은 안쪽 점이 나와야 한다. 혹시 조금 다르면 1ft 안의 가장 가까운 영역
        UV target = row.CircuitPoint!;
        PlanCircuit circuit = list.FirstOrDefault(c => c.GetPointInside().IsAlmostEqualTo(target))
            ?? list.Select(c => (Circuit: c, Distance: c.GetPointInside().DistanceTo(target)))
                   .Where(x => x.Distance < 1.0)
                   .OrderBy(x => x.Distance)
                   .Select(x => x.Circuit)
                   .FirstOrDefault()
            ?? throw new InvalidOperationException("분석한 뒤 모델이 바뀌어 빈 영역을 다시 찾지 못했습니다. 모델 준비를 다시 실행하세요");
        list.Remove(circuit);

        Room room = doc.Create.NewRoom(phase);
        try
        {
            doc.Create.NewRoom(room, circuit);
        }
        catch
        {
            doc.Delete(room.Id);
            throw;
        }
        return room;
    }
}

/// <summary>적용 결과 요약</summary>
internal sealed class PrepReport
{
    public string SiteCode { get; init; } = "";
    public string BuildingCode { get; init; } = "";
    public bool ProjectInfoChanged { get; set; }
    public int ParamsAdded { get; set; }
    public int WallsBound { get; set; }
    public int GroupsUngrouped { get; set; }
    public int RoomsCreated { get; set; }
    public int TagsAdded { get; set; }
    public int RoomsUpdated { get; set; }
    public List<string> Failed { get; } = [];
    public List<string> Warnings { get; } = [];

    public string ToText()
    {
        var sb = new StringBuilder();
        sb.AppendLine(Failed.Count == 0 ? "모델 준비를 마쳤습니다." : "모델 준비를 마쳤지만 일부 공간은 적용하지 못했습니다.");
        sb.AppendLine();
        sb.AppendLine($"• 프로젝트 정보: 현장 {SiteCode} · 동 {BuildingCode} ({(ProjectInfoChanged ? "바꿈" : "그대로")})");
        sb.AppendLine($"• 공유 매개변수: {(ParamsAdded > 0 ? $"{ParamsAdded}개 만들어 Room에 붙임" : "이미 있음")}");
        if (GroupsUngrouped > 0)
            sb.AppendLine($"• 모델 그룹: 세대 {GroupsUngrouped}개를 그룹에서 풂 (같은 그룹의 다른 세대는 그대로)");
        sb.AppendLine($"• 세대 안 벽: {(WallsBound > 0 ? $"{WallsBound}개의 룸 경계를 켬" : "바꾸지 않음")}");
        sb.AppendLine($"• 공간: 새 Room {RoomsCreated}개, 정리한 Room {RoomsUpdated}개");
        if (RoomsCreated > 0)
            sb.AppendLine($"• 방 이름표: 새 Room에 {TagsAdded}개 (원래 세대에 이름표가 있던 뷰마다)");
        sb.AppendLine("• 되돌리기: Ctrl+Z 한 번");

        if (Failed.Count > 0)
        {
            sb.AppendLine();
            sb.AppendLine($"적용하지 못한 공간 {Failed.Count}개:");
            foreach (string f in Failed) sb.AppendLine($"  - {f}");
        }
        if (Warnings.Count > 0)
        {
            sb.AppendLine();
            sb.AppendLine($"Revit 경고 {Warnings.Count}건 (처음 5건):");
            foreach (string w in Warnings.Distinct().Take(5)) sb.AppendLine($"  - {w}");
        }
        return sb.ToString();
    }
}

/// <summary>트랜잭션 중 Revit 경고 창이 뜨지 않게 모아 두었다가 결과에 보여준다</summary>
internal sealed class WarningCollector : IFailuresPreprocessor
{
    public List<string> Messages { get; } = [];

    public FailureProcessingResult PreprocessFailures(FailuresAccessor accessor)
    {
        foreach (FailureMessageAccessor f in accessor.GetFailureMessages())
        {
            if (f.GetSeverity() != FailureSeverity.Warning)
                continue;
            Messages.Add(f.GetDescriptionText());
            accessor.DeleteWarning(f);
        }
        return FailureProcessingResult.Continue;
    }

    public static void Attach(Transaction t, WarningCollector collector)
    {
        FailureHandlingOptions options = t.GetFailureHandlingOptions();
        options.SetFailuresPreprocessor(collector);
        options.SetClearAfterRollback(true);
        t.SetFailureHandlingOptions(options);
    }
}
