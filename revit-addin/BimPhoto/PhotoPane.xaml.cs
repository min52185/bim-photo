using System.Linq;
using System.Windows;
using System.Windows.Controls;
using Autodesk.Revit.DB;
using Autodesk.Revit.DB.Architecture;
using Autodesk.Revit.UI;

namespace BimPhoto;

/// <summary>Revit 오른쪽에 붙는 사진 패널. 지금은 찾은 방만 보여주고, 사진 목록은 7단계에서 붙인다</summary>
public partial class PhotoPane : Page, IDockablePaneProvider
{
    private readonly ExternalEvent _pickEvent;

    public PhotoPane()
    {
        InitializeComponent();
        _pickEvent = ExternalEvent.Create(new PickPointHandler());
    }

    public void SetupDockablePane(DockablePaneProviderData data)
    {
        data.FrameworkElement = this;
        data.InitialState = new DockablePaneState { DockPosition = DockPosition.Right };
        data.VisibleByDefault = true;
    }

    private void OnPickClick(object sender, RoutedEventArgs e) => _pickEvent.Raise();

    public void ShowResult(RoomResult result)
    {
        ElementText.Text = result.ElementInfo;

        if (result.Room is not Room room)
        {
            RoomNumberText.Text = "—";
            RoomNameText.Text = "방을 찾지 못했습니다";
            LevelText.Text = "";
            SourceText.Text = "방 안쪽 바닥을 클릭하거나 [위치 찍기]를 써보세요";
            OthersText.Text = "";
            return;
        }

        RoomNumberText.Text = room.Number;
        RoomNameText.Text = NameOf(room);
        LevelText.Text = room.Level?.Name ?? "";
        SourceText.Text = result.Source switch
        {
            RoomSource.DirectRoom => "방을 직접 선택",
            RoomSource.HostedInstance => "문 · 창 · 가구가 속한 방",
            RoomSource.WallSides => "벽에 붙은 방",
            RoomSource.ElementLocation => "선택한 요소의 위치로 찾음",
            RoomSource.PickedPoint => "찍은 지점으로 찾음",
            _ => "",
        };
        OthersText.Text = result.Others.Count == 0
            ? ""
            : "반대쪽: " + string.Join(", ", result.Others.Select(o => $"{o.Number} {NameOf(o)}"));
    }

    // Room.Name은 "이름 번호"를 합쳐 돌려주므로 이름 파라미터만 따로 읽는다
    private static string NameOf(Room room) =>
        room.get_Parameter(BuiltInParameter.ROOM_NAME)?.AsString() ?? "";
}
