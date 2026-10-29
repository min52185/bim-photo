using System.Collections.Generic;
using System.Linq;
using Autodesk.Revit.DB;
using Autodesk.Revit.DB.Architecture;

namespace BimPhoto;

/// <summary>방을 어떤 방법으로 찾았는지</summary>
public enum RoomSource
{
    DirectRoom,       // Room을 직접 선택
    HostedInstance,   // 문 · 창 · 가구가 속한 방
    WallSides,        // 벽 양쪽의 방
    ElementLocation,  // 그 밖의 요소 위치로 찾음
    PickedPoint,      // "위치 찍기"로 찍은 지점
    NotFound,
    NoRoomsInModel,   // 모델에 배치된 Room이 하나도 없음 (R-12)
}

/// <param name="Room">찾은 방. 못 찾으면 null</param>
/// <param name="Others">함께 걸린 다른 방 (벽 반대편, 문 반대편 등)</param>
/// <param name="ElementInfo">선택한 요소 설명 (확인용)</param>
public sealed record RoomResult(RoomSource Source, Room? Room, IReadOnlyList<Room> Others, string ElementInfo);

/// <summary>
/// 무엇을 선택하든 그 방을 찾는다 (결정 D-07).
/// Revit에서 Room은 클릭으로 고르기 어려워, 벽 · 바닥 · 문을 눌러도 방이 잡히게 한다.
/// 모델은 읽기만 한다.
/// </summary>
internal static class RoomResolver
{
    // 바닥 높이의 점은 방 부피 바깥으로 판정될 수 있어 위로 띄운다 (1ft ≈ 30cm)
    private const double LiftFt = 1.0;

    // 벽 면에서 방 쪽으로 더 들어가는 거리 (0.5ft ≈ 15cm)
    private const double WallSideMarginFt = 0.5;

    private static readonly XYZ Lift = new(0, 0, LiftFt);

    /// <summary>선택한 요소로 방을 찾는다. 모델 요소가 하나도 없으면(뷰만 고름 등) null</summary>
    public static RoomResult? FromSelection(Document doc, IEnumerable<ElementId> ids)
    {
        RoomResult? firstMiss = null;
        foreach (Element el in ModelElements(doc, ids))
        {
            RoomResult r = FromElement(doc, el);
            if (r.Room is not null)
                return r;
            firstMiss ??= r;
        }
        return firstMiss is null ? null : Missed(doc, firstMiss);
    }

    // 못 찾은 이유가 "모델에 Room이 없어서"인지 구분한다 (R-12)
    private static RoomResult Missed(Document doc, RoomResult miss) =>
        SpaceInfo.HasPlacedRooms(doc) ? miss : miss with { Source = RoomSource.NoRoomsInModel };

    // 프로젝트 탐색기에서 뷰 · 시트를 누른 것도 선택으로 들어온다. 방과 상관없으니 뺀다
    private static IEnumerable<Element> ModelElements(Document doc, IEnumerable<ElementId> ids) =>
        ids.Select(doc.GetElement).OfType<Element>().Where(e => e is not View);

    /// <summary>"위치 찍기"로 얻은 점. 면 위의 점이라 경계에 걸리면 주변을 조금씩 찔러본다</summary>
    public static RoomResult FromPoint(Document doc, XYZ point, string info)
    {
        XYZ p = point + Lift;
        XYZ[] nudges =
        [
            XYZ.Zero,
            new(WallSideMarginFt, 0, 0), new(-WallSideMarginFt, 0, 0),
            new(0, WallSideMarginFt, 0), new(0, -WallSideMarginFt, 0),
        ];
        foreach (XYZ d in nudges)
        {
            Room? room = doc.GetRoomAtPoint(p + d);
            if (room is not null)
                return new RoomResult(RoomSource.PickedPoint, room, [], info);
        }
        return Missed(doc, new RoomResult(RoomSource.NotFound, null, [], info));
    }

    /// <summary>선택한 요소들이 가리키는 Room을 겹치지 않게 모은다 (모델 준비에서 씀)</summary>
    public static List<Room> RoomsFromSelection(Document doc, IEnumerable<ElementId> ids) =>
        ModelElements(doc, ids)
           .Select(e => FromElement(doc, e).Room)
           .OfType<Room>()
           .GroupBy(r => r.Id.Value)
           .Select(g => g.First())
           .ToList();

    private static RoomResult FromElement(Document doc, Element el)
    {
        string info = Describe(el);

        switch (el)
        {
            case Room room:
                return new RoomResult(RoomSource.DirectRoom, room, [], info);

            // 평면도에서 가장 누르기 쉬운 것이 방 이름표다
            case RoomTag tag when tag.Room is not null:
                return new RoomResult(RoomSource.DirectRoom, tag.Room, [], info);

            case FamilyInstance fi:
                List<Room> hosted = Distinct(fi.Room, fi.ToRoom, fi.FromRoom);
                if (hosted.Count > 0)
                    return new RoomResult(RoomSource.HostedInstance, hosted[0], hosted.Skip(1).ToList(), info);
                break;

            case Wall wall when wall.Location is LocationCurve wallCurve:
                List<Room> sides = WallSideRooms(doc, wall, wallCurve.Curve);
                return sides.Count > 0
                    ? new RoomResult(RoomSource.WallSides, sides[0], sides.Skip(1).ToList(), info)
                    : new RoomResult(RoomSource.NotFound, null, [], info);
        }

        XYZ? probe = ProbePoint(el);
        Room? found = probe is null ? null : doc.GetRoomAtPoint(probe);
        return found is not null
            ? new RoomResult(RoomSource.ElementLocation, found, [], info)
            : new RoomResult(RoomSource.NotFound, null, [], info);
    }

    /// <summary>벽 중간에서 양쪽으로 (두께/2 + 여유)만큼 떨어진 두 점의 방</summary>
    private static List<Room> WallSideRooms(Document doc, Wall wall, Curve curve)
    {
        XYZ mid = curve.Evaluate(0.5, true);
        XYZ tangent = curve.ComputeDerivatives(0.5, true).BasisX.Normalize();
        XYZ normal = XYZ.BasisZ.CrossProduct(tangent).Normalize();
        double offset = wall.Width / 2 + WallSideMarginFt;

        Room? a = doc.GetRoomAtPoint(mid + normal * offset + Lift);
        Room? b = doc.GetRoomAtPoint(mid - normal * offset + Lift);
        return Distinct(a, b);
    }

    /// <summary>방을 찔러볼 대표 점. 바닥은 윗면보다 조금 위</summary>
    private static XYZ? ProbePoint(Element el)
    {
        switch (el.Location)
        {
            case LocationPoint lp:
                return lp.Point + Lift;
            case LocationCurve lc:
                return lc.Curve.Evaluate(0.5, true) + Lift;
        }

        BoundingBoxXYZ? bb = el.get_BoundingBox(null);
        if (bb is null)
            return null;

        XYZ center = (bb.Min + bb.Max) / 2;
        return el is Floor ? new XYZ(center.X, center.Y, bb.Max.Z + LiftFt) : center;
    }

    private static List<Room> Distinct(params Room?[] rooms) =>
        rooms.OfType<Room>()
             .GroupBy(r => r.Id.Value)
             .Select(g => g.First())
             .ToList();

    internal static string Describe(Element el)
    {
        string category = el.Category?.Name ?? el.GetType().Name;
        return $"{category} · {el.Name} · id {el.Id.Value}";
    }
}
