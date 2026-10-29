using System;
using System.IO;
using System.Linq;
using System.Windows;
using System.Windows.Controls;
using Autodesk.Revit.DB;
using Autodesk.Revit.DB.Architecture;
using Autodesk.Revit.UI;
using Microsoft.Web.WebView2.Core;

namespace BimPhoto;

/// <summary>
/// Revit 오른쪽에 붙는 사진 패널. 찾은 방을 보여주고, 그 방의 사진 화면(웹)을 패널 안에 띄운다 (결정 D-24).
/// 웹 화면은 보기만 한다. 모델 · 서버에 쓰지 않는다 (결정 D-05, D-20)
/// </summary>
public partial class PhotoPane : Page, IDockablePaneProvider
{
    private static readonly string LogPath = Path.Combine(
        Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData), "BimPhoto", "webview-log.txt");

    private readonly ExternalEvent _pickEvent;
    private bool _webStarted;
    private string? _pendingUrl;

    public PhotoPane()
    {
        InitializeComponent();
        _pickEvent = ExternalEvent.Create(new PickPointHandler());
        Loaded += OnLoaded;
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

        string? url = PhotoPageUrl.For(room, out string problem);
        if (url is null)
            ShowWebMessage(problem);
        else
            Navigate(url);
    }

    // ---------- 사진 화면 (WebView2) ----------

    // 패널이 처음 화면에 붙을 때 한 번만 웹 화면을 준비한다 (도킹을 바꾸면 Loaded가 다시 온다)
    private async void OnLoaded(object sender, RoutedEventArgs e)
    {
        if (_webStarted)
            return;
        _webStarted = true;
        try
        {
            // 기본 사용자 데이터 폴더는 Revit.exe 옆(Program Files)이라 쓸 수 없어 따로 준다
            string dataDir = Path.Combine(
                Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "BimPhoto", "WebView2");
            CoreWebView2Environment env = await CoreWebView2Environment.CreateAsync(null, dataDir);
            await Web.EnsureCoreWebView2Async(env);
            Web.CoreWebView2.NavigationCompleted += OnNavigationCompleted;
            Log($"준비됨 — 런타임 {env.BrowserVersionString}, "
              + $"WebView2 {typeof(CoreWebView2).Assembly.GetName().Version} ({typeof(CoreWebView2).Assembly.Location})");

            if (_pendingUrl is not null)
                Navigate(_pendingUrl);
        }
        catch (Exception ex)
        {
            Log($"준비 실패 — {ex}");
            ShowWebMessage($"웹 화면을 띄우지 못했습니다\n{ex.GetType().Name}: {ex.Message}\n\n기록: {LogPath}");
        }
    }

    private void Navigate(string url)
    {
        UrlText.Text = url;
        if (Web.CoreWebView2 is null)
        {
            _pendingUrl = url;
            return;
        }
        _pendingUrl = null;
        Web.CoreWebView2.Navigate(url);
    }

    private void OnNavigationCompleted(object? sender, CoreWebView2NavigationCompletedEventArgs e)
    {
        if (e.IsSuccess)
        {
            WebStatus.Visibility = System.Windows.Visibility.Collapsed;
            Web.Visibility = System.Windows.Visibility.Visible;
            return;
        }
        Log($"열기 실패 — {e.WebErrorStatus} {UrlText.Text}");
        ShowWebMessage($"사진 화면을 열지 못했습니다 ({e.WebErrorStatus}).\n사이트가 켜져 있는지, 인터넷이 되는지 확인하세요\n{PhotoPageUrl.Base}");
    }

    private void ShowWebMessage(string text)
    {
        // 웹 화면(네이티브 창)은 WPF 글자 위에 그려지므로 숨겨야 안내가 보인다
        Web.Visibility = System.Windows.Visibility.Hidden;
        WebStatus.Text = text;
        WebStatus.Visibility = System.Windows.Visibility.Visible;
    }

    private static void Log(string line)
    {
        try
        {
            Directory.CreateDirectory(Path.GetDirectoryName(LogPath)!);
            File.AppendAllText(LogPath, $"{DateTime.Now:yyyy-MM-dd HH:mm:ss} {line}{Environment.NewLine}");
        }
        catch (IOException)
        {
            // 기록은 확인용이라 실패해도 넘어간다
        }
    }

    // Room.Name은 "이름 번호"를 합쳐 돌려주므로 이름 파라미터만 따로 읽는다
    private static string NameOf(Room room) =>
        room.get_Parameter(BuiltInParameter.ROOM_NAME)?.AsString() ?? "";
}
