using System.Windows;
using System.Windows.Media;
using System.Windows.Media.Imaging;

namespace BimPhoto;

/// <summary>
/// 리본 버튼 그림 (결정 D-44). 사이트와 같은 파랑 바탕에 흰 그림, 노랑 한 점.
/// 그림 파일 없이 코드로 그리고, 화면 배율 200%에서도 흐리지 않게 2배 해상도로 만든다
/// </summary>
internal static class RibbonIcons
{
    public enum Kind { PhotoPane, PickPoint, PrepareModel, ExportSpaces }

    private const double Grid = 32;    // 그림을 그리는 칸 크기
    private const double Density = 2;  // 2배 해상도 (192dpi)

    private static readonly Color Brand = Color.FromRgb(0x2F, 0x62, 0xE6);
    private static readonly Color Signal = Color.FromRgb(0xF5, 0xB3, 0x01);

    /// <summary>큰 버튼용 32 × 32</summary>
    public static BitmapSource Large(Kind kind) => Render(kind, 32);

    /// <summary>작게 접힌 리본 · 빠른 실행 도구 모음용 16 × 16</summary>
    public static BitmapSource Small(Kind kind) => Render(kind, 16);

    private static BitmapSource Render(Kind kind, int size)
    {
        var visual = new DrawingVisual();
        using (DrawingContext dc = visual.RenderOpen())
        {
            dc.PushTransform(new ScaleTransform(size / Grid, size / Grid));
            Draw(dc, kind);
        }
        int pixels = (int)(size * Density);
        var bitmap = new RenderTargetBitmap(pixels, pixels, 96 * Density, 96 * Density, PixelFormats.Pbgra32);
        bitmap.Render(visual);
        bitmap.Freeze();
        return bitmap;
    }

    private static void Draw(DrawingContext dc, Kind kind)
    {
        Brush white = Brushes.White;
        var accent = new SolidColorBrush(Signal);
        Pen line = RoundPen(white, 2.2);

        dc.DrawRoundedRectangle(new SolidColorBrush(Brand), null, new Rect(1, 1, 30, 30), 7, 7);
        switch (kind)
        {
            case Kind.PhotoPane:     // 사진 — 액자 · 산 · 해
                dc.DrawRoundedRectangle(null, line, new Rect(6.5, 8.5, 19, 15), 2.5, 2.5);
                dc.DrawGeometry(null, line, Geometry.Parse("M9.5,20.5 L13.8,16.2 L17.2,19.6 L19.6,17.2 L22.5,20.1"));
                dc.DrawEllipse(accent, null, new Point(21, 12.6), 1.9, 1.9);
                break;

            case Kind.PickPoint:     // 위치 — 바닥을 찍는 핀
                dc.DrawGeometry(white, null, Geometry.Parse(
                    "M16,5.5 C11.4,5.5 8.3,8.9 8.3,13.1 C8.3,18.9 16,26.5 16,26.5 C16,26.5 23.7,18.9 23.7,13.1 C23.7,8.9 20.6,5.5 16,5.5 Z"));
                dc.DrawEllipse(accent, null, new Point(16, 13.2), 3.1, 3.1);
                break;

            case Kind.PrepareModel:  // 모델 준비 — 평면 안의 방 하나 (사이트 로고와 같은 모양)
                dc.DrawRectangle(null, line, new Rect(7, 7, 18, 18));
                dc.DrawGeometry(null, line, Geometry.Parse("M7,17.8 H17.8 V7"));
                dc.DrawRectangle(accent, null, new Rect(19.3, 19.3, 4.4, 4.4));
                break;

            case Kind.ExportSpaces:  // 공간 목록 내보내기 — 목록에서 나가는 화살표
                foreach (double y in new[] { 10.0, 16.0, 22.0 })
                    dc.DrawEllipse(white, null, new Point(9.5, y), 1.5, 1.5);
                dc.DrawLine(line, new Point(13, 10), new Point(19.5, 10));
                dc.DrawLine(line, new Point(13, 22), new Point(19.5, 22));
                dc.DrawGeometry(null, RoundPen(accent, 2.4), Geometry.Parse("M13,16 H24.5 M21.2,12.7 L24.5,16 L21.2,19.3"));
                break;
        }
    }

    private static Pen RoundPen(Brush brush, double width) => new(brush, width)
    {
        StartLineCap = PenLineCap.Round,
        EndLineCap = PenLineCap.Round,
        LineJoin = PenLineJoin.Round,
    };
}
