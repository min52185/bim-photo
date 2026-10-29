using System;

namespace BimPhoto;

/// <summary>
/// 사진 화면 주소 (데이터 형식 12장, 결정 D-24). 웹 3D 보기와 같은 주소를 패널 안 웹 화면으로 연다.
/// 공간은 (현장 코드 = 프로젝트 번호, 동, Room 번호)로 가리킨다 (결정 D-12, D-13).
/// </summary>
internal static class PhotoPageUrl
{
    /// <summary>
    /// 사이트 주소. 웹을 배포하기 전까지는 내 컴퓨터의 시험 서버(tools/aps/serve.mjs).
    /// 바꾸려면 환경 변수 BIMPHOTO_WEB_URL
    /// </summary>
    public static string Base =>
        (Environment.GetEnvironmentVariable("BIMPHOTO_WEB_URL") is { Length: > 0 } url ? url : "http://localhost:3101")
        .TrimEnd('/');

    /// <summary>공간의 사진 화면 주소. space.Problem이 null일 때만 부른다</summary>
    public static string For(SpaceInfo space) =>
        $"{Base}/photos/{Uri.EscapeDataString(space.SiteCode)}"
        + $"?b={Uri.EscapeDataString(space.BuildingCode)}&r={Uri.EscapeDataString(space.RoomNumber)}&embed=1";
}
