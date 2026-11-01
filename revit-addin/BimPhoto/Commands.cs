using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Text;
using System.Windows.Interop;
using Autodesk.Revit.Attributes;
using Autodesk.Revit.DB;
using Autodesk.Revit.DB.Architecture;
using Autodesk.Revit.UI;
using Autodesk.Revit.UI.Selection;
using BimPhoto.ModelPrep;
using Microsoft.Win32;

namespace BimPhoto;

/// <summary>
/// 리본 "모델 준비" — 이 애드인에서 모델을 바꾸는 유일한 명령 (결정 D-22).
/// 프로젝트 정보 · 공유 매개변수 · 고른 세대 나누기를 미리보기로 확인한 뒤 적용하고, Ctrl+Z 한 번으로 되돌린다.
/// </summary>
[Transaction(TransactionMode.Manual)]
public class PrepareModelCommand : IExternalCommand
{
    // Revit이 창 제목 앞에 애드인 이름("BIM 현장사진")을 붙이므로 여기엔 명령 이름만
    private const string Title = "모델 준비";

    public Result Execute(ExternalCommandData commandData, ref string message, ElementSet elements)
    {
        UIApplication uiapp = commandData.Application;
        UIDocument? uidoc = uiapp.ActiveUIDocument;
        if (uidoc is null)
            return Result.Cancelled;

        Document doc = uidoc.Document;
        if (doc.IsFamilyDocument)
        {
            TaskDialog.Show(Title, "프로젝트 파일(.rvt)에서만 쓸 수 있습니다.");
            return Result.Cancelled;
        }
        if (doc.PathName.Contains(@"\Program Files", StringComparison.OrdinalIgnoreCase))
        {
            TaskDialog.Show(Title, "Revit에 들어 있는 원본 샘플 파일입니다.\n\n먼저 [파일 → 다른 이름으로 저장]으로 복사본을 만든 뒤, 복사본에서 실행하세요.");
            return Result.Cancelled;
        }

        try
        {
            // 아무것도 선택하지 않았으면 모델 전체, 선택했으면 그것만 (결정 D-30)
            var selected = uidoc.Selection.GetElementIds();
            bool auto = selected.Count == 0;
            List<Room> rooms = auto ? PrepPlanner.AllRooms(doc) : RoomResolver.RoomsFromSelection(doc, selected);
            if (!auto && rooms.Count == 0)
            {
                TaskDialog.Show(Title, "선택한 것에서 Room을 찾지 못했습니다.\n\n선택을 풀고(Esc) 누르면 모델 전체를 검사합니다.");
                return Result.Cancelled;
            }
            List<Level>? emptyOnly = null;
            if (auto)
            {
                var scope = new ScopeWindow(doc, rooms);
                new WindowInteropHelper(scope).Owner = uiapp.MainWindowHandle;
                if (scope.ShowDialog() != true)
                    return Result.Cancelled;
                rooms = scope.SelectedRooms;
                if (scope.EmptyOnly)
                    emptyOnly = scope.SelectedLevels;
            }

            PrepPlan plan = PrepPlanner.Analyze(doc, rooms, auto, emptyOnly);
            var window = new PrepWindow(plan);
            new WindowInteropHelper(window).Owner = uiapp.MainWindowHandle;
            if (window.ShowDialog() != true)
                return Result.Cancelled;

            PrepReport report = PrepApplier.Apply(uiapp.Application, doc, plan);
            TaskDialog.Show(Title, report.ToText());
            return Result.Succeeded;
        }
        catch (Exception ex)
        {
            message = $"모델 준비 중 오류가 나서 아무것도 바꾸지 않았습니다.\n{ex.Message}";
            return Result.Failed;
        }
    }
}

/// <summary>
/// 리본 "공간 목록 내보내기" (R-11). 관리자 웹 "공간 등록"에 올릴 파일을 만든다.
/// 모델은 읽기만 하고 서버에도 쓰지 않는다 (결정 D-20)
/// </summary>
[Transaction(TransactionMode.ReadOnly)]
public class ExportSpacesCommand : IExternalCommand
{
    private const string Title = "공간 목록 내보내기";

    public Result Execute(ExternalCommandData commandData, ref string message, ElementSet elements)
    {
        Document? doc = commandData.Application.ActiveUIDocument?.Document;
        if (doc is null || doc.IsFamilyDocument)
        {
            TaskDialog.Show(Title, "프로젝트 파일(.rvt)에서만 쓸 수 있습니다.");
            return Result.Cancelled;
        }

        SpaceExportPlan plan = SpaceExport.Collect(doc);
        if (plan.SiteCode.Length == 0)
        {
            TaskDialog.Show(Title, SpaceInfo.NoSiteCode);
            return Result.Cancelled;
        }
        if (plan.Rows.Count == 0 && plan.Skipped == 0)
        {
            TaskDialog.Show(Title, SpaceInfo.NoRooms);
            return Result.Cancelled;
        }

        var confirm = new TaskDialog(Title)
        {
            MainInstruction = plan.Rows.Count > 0
                ? $"현장 {plan.SiteCode} · 공간 {plan.Rows.Count}개를 내보냅니다"
                : "내보낼 수 있는 공간이 없습니다",
            MainContent = plan.Summary(),
            ExpandedContent = plan.SkippedDetails(),
            CommonButtons = plan.Rows.Count > 0
                ? TaskDialogCommonButtons.Ok | TaskDialogCommonButtons.Cancel
                : TaskDialogCommonButtons.Close,
        };
        if (confirm.Show() != TaskDialogResult.Ok)
            return Result.Cancelled;

        string modelName = doc.PathName.Length > 0 ? Path.GetFileName(doc.PathName) : doc.Title;
        var dialog = new SaveFileDialog
        {
            Title = "공간 목록 저장",
            Filter = "공간 목록 (*.json)|*.json",
            FileName = $"{SafeFileName(plan.SiteCode)}-spaces-{DateTime.Now:yyyyMMdd}.json",
            InitialDirectory = doc.PathName.Length > 0 ? Path.GetDirectoryName(doc.PathName) : "",
        };
        if (dialog.ShowDialog() != true)
            return Result.Cancelled;

        try
        {
            // 웹에서 읽는 파일이라 BOM 없는 UTF-8
            File.WriteAllText(dialog.FileName, SpaceExport.ToJson(plan, modelName, DateTimeOffset.Now), new UTF8Encoding(false));
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
        {
            TaskDialog.Show(Title, $"저장하지 못했습니다.\n{ex.Message}");
            return Result.Failed;
        }

        TaskDialog.Show(Title, $"공간 {plan.Rows.Count}개를 저장했습니다.\n{dialog.FileName}\n\n"
                             + "관리자 웹의 [공간 등록]에서 이 파일을 올리면 공간과 QR이 만들어집니다.");
        return Result.Succeeded;
    }

    private static string SafeFileName(string name) =>
        string.Concat(name.Select(c => Path.GetInvalidFileNameChars().Contains(c) ? '_' : c));
}

/// <summary>리본 "사진 패널" — 닫았던 패널을 다시 연다</summary>
[Transaction(TransactionMode.ReadOnly)]
public class ShowPaneCommand : IExternalCommand
{
    public Result Execute(ExternalCommandData commandData, ref string message, ElementSet elements)
    {
        commandData.Application.GetDockablePane(App.PaneId).Show();
        return Result.Succeeded;
    }
}

/// <summary>리본 "위치 찍기"</summary>
[Transaction(TransactionMode.ReadOnly)]
public class PickPointCommand : IExternalCommand
{
    public Result Execute(ExternalCommandData commandData, ref string message, ElementSet elements)
    {
        PointPicker.Pick(commandData.Application.ActiveUIDocument);
        return Result.Succeeded;
    }
}

/// <summary>패널의 "위치 찍기" 버튼. 패널 버튼은 Revit API 밖에서 눌리므로 ExternalEvent로 넘긴다</summary>
public class PickPointHandler : IExternalEventHandler
{
    public void Execute(UIApplication app) => PointPicker.Pick(app.ActiveUIDocument);

    public string GetName() => "BimPhoto.PickPoint";
}

internal static class PointPicker
{
    /// <summary>요소 표면의 한 점을 찍게 하고, 그 위치의 방을 패널에 표시한다</summary>
    public static void Pick(UIDocument? uidoc)
    {
        if (uidoc is null)
            return;

        try
        {
            Reference picked = uidoc.Selection.PickObject(
                ObjectType.PointOnElement, "방 안쪽 바닥을 클릭하세요 (Esc: 취소)");

            Document doc = uidoc.Document;
            Element? el = doc.GetElement(picked);
            string info = el is null ? "" : RoomResolver.Describe(el);

            App.Pane?.ShowResult(RoomResolver.FromPoint(doc, picked.GlobalPoint, info));
            uidoc.Application.GetDockablePane(App.PaneId).Show();
        }
        catch (Autodesk.Revit.Exceptions.OperationCanceledException)
        {
            // Esc로 취소
        }
    }
}
