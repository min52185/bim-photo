using System;
using System.Linq;
using Autodesk.Revit.DB;
using Autodesk.Revit.UI;
using Autodesk.Revit.UI.Events;

namespace BimPhoto;

/// <summary>
/// Revit 시작 시 사진 패널과 리본 버튼을 등록하고, 선택이 바뀔 때마다 패널을 갱신한다.
/// 모델은 수정하지 않는다 (결정 D-05). 선택 감지는 SelectionChanged (결정 D-06).
/// </summary>
public class App : IExternalApplication
{
    public static readonly DockablePaneId PaneId = new(new Guid("EDAF2719-6526-4534-9803-934FE68DACE4"));

    internal static PhotoPane? Pane { get; private set; }

    public Result OnStartup(UIControlledApplication app)
    {
        Pane = new PhotoPane();
        app.RegisterDockablePane(PaneId, "빔스타그램", Pane);
        CreateRibbon(app);
        app.SelectionChanged += OnSelectionChanged;
        return Result.Succeeded;
    }

    public Result OnShutdown(UIControlledApplication app)
    {
        app.SelectionChanged -= OnSelectionChanged;
        return Result.Succeeded;
    }

    private static void CreateRibbon(UIControlledApplication app)
    {
        const string tabName = "빔스타그램";   // 사이트 이름과 같게 (결정 D-44)
        try
        {
            app.CreateRibbonTab(tabName);
        }
        catch (Autodesk.Revit.Exceptions.ArgumentException)
        {
            // 이미 있는 탭
        }

        RibbonPanel panel = app.CreateRibbonPanel(tabName, "현장사진");
        string assembly = typeof(App).Assembly.Location;

        panel.AddItem(new PushButtonData("BimPhoto.ShowPane", "사진 패널", assembly, typeof(ShowPaneCommand).FullName)
        {
            LargeImage = RibbonIcons.Large(RibbonIcons.Kind.PhotoPane),
            Image = RibbonIcons.Small(RibbonIcons.Kind.PhotoPane),
            ToolTip = "빔스타그램 사진 패널을 엽니다",
        });
        panel.AddItem(new PushButtonData("BimPhoto.PickPoint", "위치 찍기", assembly, typeof(PickPointCommand).FullName)
        {
            LargeImage = RibbonIcons.Large(RibbonIcons.Kind.PickPoint),
            Image = RibbonIcons.Small(RibbonIcons.Kind.PickPoint),
            ToolTip = "모델에서 한 지점을 찍어 그 위치의 방을 찾습니다",
            LongDescription = "방 안쪽 바닥을 클릭하세요. 평면도와 3D 뷰 모두에서 쓸 수 있습니다.",
        });

        // 모델을 바꾸는 버튼은 사진 보기와 패널을 따로 둔다 (결정 D-22). 내보내기는 읽기만 하지만 관리 작업이라 여기에
        RibbonPanel admin = app.CreateRibbonPanel(tabName, "모델 관리");
        admin.AddItem(new PushButtonData("BimPhoto.PrepareModel", "모델 준비", assembly, typeof(PrepareModelCommand).FullName)
        {
            LargeImage = RibbonIcons.Large(RibbonIcons.Kind.PrepareModel),
            Image = RibbonIcons.Small(RibbonIcons.Kind.PrepareModel),
            ToolTip = "모델을 바꿉니다 — 프로젝트 정보 · 공유 매개변수 · Room의 호 · 공간종류, 켠 세대 타입 나누기",
            LongDescription = "아무것도 선택하지 않고 누르면 모델 전체를 검사하고, Room을 선택하고 누르면 그것만 봅니다. "
                            + "적용하기 전에 미리보기를 보여주고, 적용한 뒤에도 Ctrl+Z 한 번으로 되돌릴 수 있습니다.",
        });
        admin.AddItem(new PushButtonData("BimPhoto.ExportSpaces", "공간 목록\n내보내기", assembly, typeof(ExportSpacesCommand).FullName)
        {
            LargeImage = RibbonIcons.Large(RibbonIcons.Kind.ExportSpaces),
            Image = RibbonIcons.Small(RibbonIcons.Kind.ExportSpaces),
            ToolTip = "모델은 바꾸지 않습니다 — Room 목록을 관리자 웹 [공간 등록]에 올릴 파일(.json)로 저장합니다",
            LongDescription = "현장 코드(프로젝트 번호) · 동 · Room 번호 · 이름 · 층 · 호 · 공간종류 · 면적을 저장합니다. "
                            + "동이 없거나 번호가 겹치는 Room은 빼고, 저장하기 전에 목록을 보여줍니다.",
        });
    }

    private static void OnSelectionChanged(object? sender, SelectionChangedEventArgs e)
    {
        Document? doc = e.GetDocument();
        if (Pane is null || doc is null)
            return;

        var ids = e.GetSelectedElements();
        // 빈 곳을 눌러 선택이 풀려도 마지막으로 찾은 방은 그대로 보여준다
        if (ids.Count == 0)
            return;

        // 뷰 · 시트만 고른 경우도 마지막 방을 그대로 둔다
        RoomResult? result = RoomResolver.FromSelection(doc, ids.ToList());
        if (result is not null)
            Pane.ShowResult(result);
    }
}
