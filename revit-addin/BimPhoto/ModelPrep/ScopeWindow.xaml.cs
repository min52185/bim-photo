using System.Collections.Generic;
using System.Linq;
using System.Windows;
using Autodesk.Revit.DB;
using Autodesk.Revit.DB.Architecture;

namespace BimPhoto.ModelPrep;

/// <summary>모델 전체 검사 전에 층을 고른다 (결정 D-30, D-31). 시간이 얼마나 걸릴지 모르는 분석을 알리고 시작한다</summary>
public partial class ScopeWindow : Window
{
    // 화면이 값을 읽으려면 public 이어야 한다 (WPF 바인딩)
    public sealed class LevelChoice
    {
        public string Label { get; init; } = "";
        public bool Checked { get; set; } = true;
        public required Level Level { get; init; }
        public List<Room> Rooms { get; init; } = [];
    }

    private readonly List<LevelChoice> _levels;

    public List<Room> SelectedRooms => _levels.Where(l => l.Checked).SelectMany(l => l.Rooms).ToList();
    public List<Level> SelectedLevels => _levels.Where(l => l.Checked).Select(l => l.Level).ToList();
    public bool EmptyOnly => EmptyOnlyBox.IsChecked == true;

    public ScopeWindow(Document doc, List<Room> rooms)
    {
        InitializeComponent();
        _levels = new FilteredElementCollector(doc).OfClass(typeof(Level)).Cast<Level>()
            .OrderBy(l => l.Elevation)
            .Select(l =>
            {
                List<Room> onLevel = rooms.Where(r => r.LevelId == l.Id).ToList();
                // Room이 있는 모델에서 Room 0개인 층은 GL · 피트 같은 기준 층이다. 벽이 지나가 다른 층 공간이 겹쳐 잡히므로 꺼 둔다
                return new LevelChoice
                {
                    Label = $"{l.Name} — Room {onLevel.Count}개",
                    Checked = onLevel.Count > 0 || rooms.Count == 0,
                    Level = l,
                    Rooms = onLevel,
                };
            })
            .ToList();
        LevelList.ItemsSource = _levels;
        EmptyOnlyBox.IsChecked = rooms.Count == 0;   // Room이 하나도 없는 모델은 이것밖에 할 수 없다
    }

    private void OnStart(object sender, RoutedEventArgs e)
    {
        if (EmptyOnly ? SelectedLevels.Count == 0 : SelectedRooms.Count == 0)
        {
            MessageBox.Show(this, "검사할 층을 하나 이상 고르세요", "확인이 필요합니다", MessageBoxButton.OK, MessageBoxImage.Warning);
            return;
        }
        DialogResult = true;
    }
}
