using System;
using Autodesk.Revit.DB;
using Autodesk.Revit.DB.Architecture;
using BimPhoto.ModelPrep;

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

    /// <summary>Room의 사진 화면 주소. 현장 코드가 비어 있으면 null과 그 이유</summary>
    public static string? For(Room room, out string problem)
    {
        ProjectInfo info = room.Document.ProjectInformation;
        string site = info.Number?.Trim() ?? "";
        // 동은 Room의 현장사진_동, 비어 있으면 프로젝트 정보의 건물 이름
        string building = SharedParams.Get(room, SharedParams.Building);
        if (building.Length == 0)
            building = info.BuildingName?.Trim() ?? "";

        problem = site.Length == 0 ? "프로젝트 번호(현장 코드)가 비어 있습니다. 관리 → 프로젝트 정보에서 넣거나 [모델 준비]를 실행하세요"
                : building.Length == 0 ? "동 정보가 없습니다. Room의 현장사진_동이나 프로젝트 정보의 건물 이름을 넣으세요"
                : "";
        if (problem.Length > 0)
            return null;

        return $"{Base}/photos/{Uri.EscapeDataString(site)}"
             + $"?b={Uri.EscapeDataString(building)}&r={Uri.EscapeDataString(room.Number)}&embed=1";
    }
}
