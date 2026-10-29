using System.Linq;
using Autodesk.Revit.DB;
using Autodesk.Revit.DB.Architecture;
using BimPhoto.ModelPrep;

namespace BimPhoto;

/// <summary>
/// Room 하나가 서버의 어느 공간인지 (데이터 형식 1장, 결정 D-12, D-13).
/// 현장 = 프로젝트 번호, 동 = Room의 현장사진_동 (비어 있으면 프로젝트 정보의 건물 이름), 공간 = Room 번호.
/// 모델은 읽기만 한다 (결정 D-05)
/// </summary>
internal sealed record SpaceInfo(
    string SiteCode, string BuildingCode, string RoomNumber, string Name, string Level, string Unit, string SpaceType)
{
    public const string NoSiteCode =
        "프로젝트 번호(현장 코드)가 비어 있습니다. 관리 → 프로젝트 정보에서 넣거나 [모델 준비]를 실행하세요";

    public const string NoBuilding =
        "동 정보가 없습니다. Room의 현장사진_동이나 프로젝트 정보의 건물 이름을 넣으세요";

    public const string NoRooms =
        "이 모델에는 배치된 Room이 없습니다. 건축 → 룸으로 공간마다 Room을 배치해야 사진을 연결할 수 있습니다";

    public static SpaceInfo Of(Room room)
    {
        ProjectInfo info = room.Document.ProjectInformation;
        string building = SharedParams.Get(room, SharedParams.Building);
        if (building.Length == 0)
            building = info.BuildingName?.Trim() ?? "";

        return new SpaceInfo(
            SiteCodeOf(room.Document),
            building,
            room.Number?.Trim() ?? "",
            NameOf(room),
            room.Level?.Name ?? "",
            SharedParams.Get(room, SharedParams.Unit),
            SharedParams.Get(room, SharedParams.SpaceType));
    }

    public static string SiteCodeOf(Document doc) => doc.ProjectInformation?.Number?.Trim() ?? "";

    /// <summary>사진 화면 주소를 만들 수 없는 이유 (R-12). 만들 수 있으면 null</summary>
    public string? Problem =>
        SiteCode.Length == 0 ? NoSiteCode
        : BuildingCode.Length == 0 ? NoBuilding
        : RoomNumber.Length == 0 ? "Room 번호가 비어 있습니다. Room을 선택해 특성 창에서 번호를 넣으세요"
        : null;

    /// <summary>현장 › 동 › 층 › 호. 예: "SNOWDON › 101동 › L3 › 308호". 공용부는 호가 없다</summary>
    public string Path =>
        string.Join(" › ", new[]
        {
            SiteCode.Length > 0 ? SiteCode : "(현장 코드 없음)",
            BuildingCode.Length > 0 ? $"{BuildingCode}동" : "(동 없음)",
            Level,
            Unit.Length > 0 ? $"{Unit}호" : "",
        }.Where(s => s.Length > 0));

    // Room.Name은 "이름 번호"를 합쳐 돌려주므로 이름 파라미터만 따로 읽는다
    public static string NameOf(Room room) =>
        room.get_Parameter(BuiltInParameter.ROOM_NAME)?.AsString()?.Trim() ?? "";

    /// <summary>모델에 배치된(면적이 있는) Room이 하나라도 있는지</summary>
    public static bool HasPlacedRooms(Document doc) =>
        new FilteredElementCollector(doc)
            .OfCategory(BuiltInCategory.OST_Rooms)
            .OfType<Room>()
            .Any(r => r.Area > 0);
}
