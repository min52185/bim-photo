using System;
using System.Collections.Generic;
using System.Windows.Interop;
using Autodesk.Revit.Attributes;
using Autodesk.Revit.DB;
using Autodesk.Revit.DB.Architecture;
using Autodesk.Revit.UI;
using Autodesk.Revit.UI.Selection;
using BimPhoto.ModelPrep;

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
            List<Room> rooms = PrepPlanner.PickRooms(uidoc);
            if (rooms.Count == 0)
            {
                TaskDialog.Show(Title, "고른 Room이 없습니다.\n\n나눌 세대와 공용부를 룸 일람표에서 선택하거나, 버튼을 누른 뒤 안쪽 바닥을 클릭하세요.");
                return Result.Cancelled;
            }

            PrepPlan plan = PrepPlanner.Analyze(doc, rooms);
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
