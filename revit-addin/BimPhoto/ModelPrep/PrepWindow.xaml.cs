using System.Linq;
using System.Windows;
using System.Windows.Controls;

namespace BimPhoto.ModelPrep;

/// <summary>모델 준비 미리보기. 확인하고 고친 뒤 [적용]을 눌러야 모델이 바뀐다</summary>
public partial class PrepWindow : Window
{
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
            ? "현장사진_동 · 현장사진_호 · 현장사진_공간종류 — 이미 Room에 있습니다"
            : $"새로 만들어 Room에 붙입니다: {string.Join(" · ", plan.MissingParams)}";

        RowsGrid.ItemsSource = plan.Rows;
        NoticeText.Text = string.Join("\n", plan.Notices);
    }

    private static string Now(string value) => value.Length == 0 ? "지금: 비어 있음" : $"지금: {value}";

    private void OnApply(object sender, RoutedEventArgs e)
    {
        RowsGrid.CommitEdit(DataGridEditingUnit.Row, true);
        _plan.SiteCode = SiteBox.Text.Trim();
        _plan.BuildingCode = BuildingBox.Text.Trim();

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
        foreach (PrepRow r in rows)
        {
            r.NewNumber = r.NewNumber.Trim();
            r.Name = r.Name.Trim();
            r.Unit = r.Unit.Trim();
            if (r.NewNumber.Length == 0 || r.Name.Length == 0)
                return $"번호와 이름은 비울 수 없습니다 (지금 번호 {r.CurrentNumber})";
            if (!SpaceTypes.IsKnown(r.SpaceType))
                return $"{r.NewNumber}의 공간종류를 목록에서 고르세요";
        }

        var dup = rows.GroupBy(r => r.NewNumber).Where(g => g.Count() > 1).Select(g => g.Key).ToList();
        if (dup.Count > 0)
            return $"새 번호가 서로 겹칩니다: {string.Join(", ", dup)}";

        var taken = rows.Select(r => r.NewNumber).Where(_plan.OtherNumbers.Contains).ToList();
        if (taken.Count > 0)
            return $"표에 없는 다른 Room이 이미 쓰는 번호입니다: {string.Join(", ", taken)}";

        return null;
    }
}
