using Autodesk.Revit.Attributes;
using Autodesk.Revit.DB;
using Autodesk.Revit.UI;
using Autodesk.Revit.UI.Selection;

namespace BimPhoto;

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
