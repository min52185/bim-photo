using System;
using System.Collections.Generic;
using System.Linq;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Data;
using System.Windows.Media;
using System.Windows.Shapes;

namespace BimPhoto.ModelPrep;

/// <summary>
/// 모델 준비 미리보기 (결정 D-30). 타입마다 대표 세대의 공간을 확인하고 고친 뒤 [적용]을 눌러야 모델이 바뀐다.
/// 타입에서 고친 값은 [적용]할 때 그 타입의 세대 줄 전체로 옮긴다
/// </summary>
public partial class PrepWindow : Window
{
    private static readonly Brush PartFill = new SolidColorBrush(Color.FromRgb(0xF1, 0xF5, 0xF9));
    private static readonly Brush PartOff = new SolidColorBrush(Color.FromRgb(0xFA, 0xFA, 0xFA));
    private static readonly Brush PartPicked = new SolidColorBrush(Color.FromRgb(0xBF, 0xDB, 0xFE));
    private static readonly Brush PartLine = new SolidColorBrush(Color.FromRgb(0x47, 0x55, 0x69));

    private readonly PrepPlan _plan;

    public PrepWindow(PrepPlan plan)
    {
        InitializeComponent();
        _plan = plan;

        SiteBox.Text = plan.SiteCode;
        BuildingBox.Text = plan.BuildingCode;
        SiteNow.Text = Now(plan.CurrentSiteCode);
        BuildingNow.Text = Now(plan.CurrentBuildingCode) + " — Room마다 동을 적지 않으면 이 값이 동이 됩니다";

        ParamsText.Text = plan.MissingParams.Count == 0
            ? "공유 매개변수 현장사진_동 · 호 · 공간종류는 이미 Room에 있습니다"
            : $"공유 매개변수를 새로 만들어 Room에 붙입니다: {string.Join(" · ", plan.MissingParams)}";

        int units = plan.Types.Sum(t => t.Units.Count);
        SummaryText.Text = "②"
                           + (plan.ExistingRooms.Count > 0 ? $" 이름 유지 Room {plan.ExistingRooms.Count}개 ·" : "")
                           + $" 나눌 수 있는 세대 {units}개 · 타입 {plan.Types.Count}개"
                           + (plan.Exceptions.Count > 0 ? $" · 예외 {plan.Exceptions.Count}줄" : "")
                           + (plan.Commons.Count > 0 ? $" · 공용부 {plan.Commons.Count}개" : "")
                           + (plan.EmptySpaces.Count > 0 ? $" · Room 없는 공간 {plan.EmptySpaces.Count}개 (이름 찾음 {plan.EmptySpaces.Count(r => r.Apply)})" : "")
                           + (plan.PreparedCount > 0 ? $" · 이미 준비됨 {plan.PreparedCount}개 (건너뜀)" : "");

        Fill(ExceptionsGrid, ExceptionsTab, "예외", plan.Exceptions);
        Fill(CommonsGrid, CommonsTab, "공용부", plan.Commons);
        Fill(ExistingGrid, ExistingTab, "이름 유지", plan.ExistingRooms);
        Fill(EmptyGrid, EmptyTab, "Room 없는 공간", plan.EmptySpaces);

        TypesTab.Header = $"세대 타입 ({plan.Types.Count})";
        TypeList.ItemsSource = plan.Types;
        if (plan.Types.Count > 0)
            TypeList.SelectedIndex = 0;
        else
            TypesTab.Visibility = Visibility.Collapsed;
        // 세대 나누기는 꺼져 있을 수 있으므로, 실제로 적용될 이름 유지 표부터 보여준다
        Tabs.SelectedItem = new[] { ExistingTab, TypesTab, ExceptionsTab, EmptyTab, CommonsTab }.FirstOrDefault(t => t.Visibility == Visibility.Visible);

        NoticeText.Text = string.Join("\n", plan.Notices);
    }

    private static string Now(string value) => value.Length == 0 ? "지금: 비어 있음" : $"지금: {value}";

    private static void Fill(DataGrid grid, TabItem tab, string title, List<PrepRow> rows)
    {
        if (rows.Count == 0)
        {
            tab.Visibility = Visibility.Collapsed;
            return;
        }
        tab.Header = $"{title} ({rows.Count})";
        AddRowColumns(grid);
        grid.ItemsSource = rows;
    }

    // 예외 · 공용부 · 이름 유지 표는 줄 단위로 고치는 같은 모양이다
    private static void AddRowColumns(DataGrid grid)
    {
        grid.AutoGenerateColumns = false;
        grid.CanUserAddRows = false;
        grid.CanUserDeleteRows = false;
        grid.CanUserReorderColumns = false;
        grid.HeadersVisibility = DataGridHeadersVisibility.Column;
        grid.GridLinesVisibility = DataGridGridLinesVisibility.Horizontal;
        grid.HorizontalGridLinesBrush = new SolidColorBrush(Color.FromRgb(0xEE, 0xEE, 0xEE));
        grid.RowHeight = 26;

        DataGridTextColumn Text(string header, double width, string path, bool readOnly) => new()
        {
            Header = header,
            Width = width,
            IsReadOnly = readOnly,
            Binding = new Binding(path) { Mode = readOnly ? BindingMode.OneWay : BindingMode.TwoWay },
        };

        grid.Columns.Add(new DataGridCheckBoxColumn
        {
            Header = "적용",
            Width = 45,
            Binding = new Binding(nameof(PrepRow.Apply)) { UpdateSourceTrigger = UpdateSourceTrigger.PropertyChanged },
        });
        grid.Columns.Add(Text("구분", 70, nameof(PrepRow.Kind), true));
        grid.Columns.Add(Text("층", 110, nameof(PrepRow.Level), true));
        grid.Columns.Add(Text("지금 번호", 80, nameof(PrepRow.CurrentNumber), true));
        grid.Columns.Add(Text("새 번호", 90, nameof(PrepRow.NewNumber), false));
        grid.Columns.Add(Text("이름", 120, nameof(PrepRow.Name), false));
        grid.Columns.Add(Text("호", 60, nameof(PrepRow.Unit), false));
        grid.Columns.Add(new DataGridComboBoxColumn
        {
            Header = "공간종류",
            Width = 110,
            ItemsSource = SpaceTypes.All,
            SelectedItemBinding = new Binding(nameof(PrepRow.SpaceType)),
        });
        grid.Columns.Add(Text("면적㎡", 60, nameof(PrepRow.AreaText), true));
        DataGridTextColumn note = Text("확인할 점", 300, nameof(PrepRow.Note), true);
        note.Width = new DataGridLength(1, DataGridLengthUnitType.Star);
        grid.Columns.Add(note);
    }

    // ---------- 타입 ----------

    private PrepType? SelectedType => TypeList.SelectedItem as PrepType;

    private void OnTypeSelected(object sender, SelectionChangedEventArgs e)
    {
        PartsGrid.CommitEdit(DataGridEditingUnit.Row, true);
        if (SelectedType is not PrepType type)
            return;
        UnitsText.Text = $"세대: {type.UnitsText}";
        PartsGrid.ItemsSource = type.Parts;
        DrawPlan();
    }

    private void OnPartSelected(object sender, SelectionChangedEventArgs e) => DrawPlan();

    private void OnPlanResized(object sender, SizeChangedEventArgs e) => DrawPlan();

    /// <summary>대표 세대의 평면을 창 크기에 맞춰 그린다. 위가 북쪽(+Y)이 되도록 Y를 뒤집는다</summary>
    private void DrawPlan()
    {
        PlanCanvas.Children.Clear();
        if (SelectedType is not PrepType type)
            return;
        var points = type.Parts.SelectMany(p => p.Outline).ToList();
        double width = PlanCanvas.ActualWidth, height = PlanCanvas.ActualHeight;
        if (points.Count == 0 || width <= 0 || height <= 0)
            return;

        const double pad = 12;
        double minX = points.Min(p => p.X), maxX = points.Max(p => p.X);
        double minY = points.Min(p => p.Y), maxY = points.Max(p => p.Y);
        double scale = Math.Min((width - pad * 2) / Math.Max(maxX - minX, 0.1), (height - pad * 2) / Math.Max(maxY - minY, 0.1));
        Point Place(double x, double y) => new(pad + (x - minX) * scale, height - pad - (y - minY) * scale);

        var picked = PartsGrid.SelectedItem as PrepTypePart;
        foreach (PrepTypePart part in type.Parts.Where(p => p.Outline.Count > 0))
        {
            PlanCanvas.Children.Add(new Polygon
            {
                Points = new PointCollection(part.Outline.Select(p => Place(p.X, p.Y))),
                Fill = part == picked ? PartPicked : part.Apply ? PartFill : PartOff,
                Stroke = PartLine,
                StrokeThickness = 1,
            });
        }
        foreach (PrepTypePart part in type.Parts.Where(p => p.Outline.Count > 0))
        {
            var mark = new TextBlock { Text = part.Mark, FontWeight = FontWeights.SemiBold };
            Point at = Place(part.Center.X, part.Center.Y);
            Canvas.SetLeft(mark, at.X - 7);
            Canvas.SetTop(mark, at.Y - 9);
            PlanCanvas.Children.Add(mark);
        }
    }

    // ---------- 예외 ----------

    private void OnToggleExceptions(object sender, RoutedEventArgs e) => Toggle(ExceptionsGrid, sender);

    private void OnToggleEmpty(object sender, RoutedEventArgs e) => Toggle(EmptyGrid, sender);

    private static void Toggle(DataGrid grid, object button)
    {
        grid.CommitEdit(DataGridEditingUnit.Row, true);
        bool on = (string)((Button)button).Tag == "on";
        foreach (PrepRow row in grid.SelectedItems.OfType<PrepRow>())
            row.Apply = on;
        grid.Items.Refresh();
    }

    // ---------- 적용 ----------

    private void OnApply(object sender, RoutedEventArgs e)
    {
        foreach (DataGrid grid in new[] { PartsGrid, ExceptionsGrid, EmptyGrid, CommonsGrid, ExistingGrid })
            grid.CommitEdit(DataGridEditingUnit.Row, true);
        _plan.SiteCode = SiteBox.Text.Trim();
        _plan.BuildingCode = BuildingBox.Text.Trim();

        foreach (PrepType type in _plan.Types)
        {
            foreach (PrepTypePart part in type.Parts)
            {
                foreach (PrepRow row in part.Rows)
                {
                    row.Apply = type.Apply && part.Apply;
                    row.Name = part.Name;
                    row.SpaceType = part.SpaceType;
                }
            }
        }

        // 나누기로 한 세대는 이름 유지 줄을 쓰지 않는다. 한 Room에 두 줄이 적용되면 안 된다 (결정 D-39)
        var splitRooms = _plan.Rows.Where(r => r.Apply && r.Kind == "세대" && r.RoomId is not null).Select(r => r.RoomId!.Value).ToHashSet();
        foreach (PrepRow row in _plan.ExistingRooms.Where(r => r.RoomId is not null && splitRooms.Contains(r.RoomId.Value)))
            row.Apply = false;

        string? problem = Validate();
        if (problem is not null)
        {
            MessageBox.Show(this, problem, "확인이 필요합니다", MessageBoxButton.OK, MessageBoxImage.Warning);
            return;
        }
        DialogResult = true;
    }

    private string? Validate()
    {
        if (_plan.SiteCode.Length == 0)
            return "현장 코드(프로젝트 번호)를 입력하세요";
        if (_plan.BuildingCode.Length == 0)
            return "동(건물 이름)을 입력하세요";

        var rows = _plan.Rows.Where(r => r.Apply).ToList();
        if (rows.Count == 0)
            return "적용할 공간이 없습니다. 줄을 켜거나 취소하세요";
        foreach (PrepRow r in rows)
        {
            r.NewNumber = r.NewNumber.Trim();
            r.Name = r.Name.Trim();
            r.Unit = r.Unit.Trim();
            if (r.NewNumber.Length == 0 || r.Name.Length == 0)
                return $"번호와 이름은 비울 수 없습니다 ({r.Kind} {r.CurrentNumber} {r.Level})";
            if (!SpaceTypes.IsKnown(r.SpaceType))
                return $"{r.NewNumber}의 공간종류를 목록에서 고르세요";
        }

        // 번호를 바꾸는 줄만 본다. 이름 유지 줄의 겹침은 원래 모델에 있던 것이라 분석 때 알렸다
        var dup = rows.GroupBy(r => r.NewNumber)
            .Where(g => g.Count() > 1 && g.Any(r => r.NewNumber != r.CurrentNumber))
            .Select(g => g.Key)
            .ToList();
        if (dup.Count > 0)
            return $"새 번호가 서로 겹칩니다: {string.Join(", ", dup)}";

        var taken = rows.Where(r => r.NewNumber != r.CurrentNumber).Select(r => r.NewNumber).Where(_plan.OtherNumbers.Contains).ToList();
        if (taken.Count > 0)
            return $"표에 없는 다른 Room이 이미 쓰는 번호입니다: {string.Join(", ", taken)}";

        return null;
    }
}
