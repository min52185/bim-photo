using System.Linq;
using System.Text.RegularExpressions;

namespace BimPhoto.ModelPrep;

/// <summary>
/// 공간종류 목록과 이름 → 종류 규칙.
/// 목록의 글자 그대로 써야 Revit 패널에서 공간종류로 거를 때 한 묶음이 된다 ("욕실" · "화장실"이 섞이지 않게).
/// </summary>
public static class SpaceTypes
{
    public static string[] All { get; } =
    [
        "거실", "침실", "주방", "화장실", "현관", "발코니", "다용도실", "드레스룸",
        "복도", "계단실", "엘리베이터홀", "기계실", "주차장", "피트", "옥상", "외부", "PD실", "EPS실", "TPS실", "근생", "사무실", "로비", "기타",
    ];

    // 공용부로 보는 이름 → 공간종류
    private static readonly (Regex Pattern, string Type)[] CommonRules =
    [
        (new Regex("corridor|복도|hallway|vestibule|전실", RegexOptions.IgnoreCase), "복도"),
        (new Regex("stair|계단", RegexOptions.IgnoreCase), "계단실"),
        (new Regex("elev|엘리베이터|승강", RegexOptions.IgnoreCase), "엘리베이터홀"),
        (new Regex("machine|mech|기계|공조|전기실|발전기|저수조|펌프", RegexOptions.IgnoreCase), "기계실"),
        (new Regex("parking|garage|주차", RegexOptions.IgnoreCase), "주차장"),
        (new Regex("\\bpit\\b|피트", RegexOptions.IgnoreCase), "피트"),
        (new Regex("\\broof\\b|옥상|옥탑|지붕", RegexOptions.IgnoreCase), "옥상"),
        (new Regex("lobby|로비|hall\\b|홀", RegexOptions.IgnoreCase), "로비"),
    ];

    // 세대 안 실 이름 → 공간종류. 이런 이름의 Room은 이미 실별로 나뉜 것이다 (결정 D-30)
    private static readonly (Regex Pattern, string Type)[] RoomRules =
    [
        (new Regex("거실|living", RegexOptions.IgnoreCase), "거실"),
        (new Regex("침실|안방|bed ?room", RegexOptions.IgnoreCase), "침실"),
        (new Regex("주방|식당|kitchen|dining", RegexOptions.IgnoreCase), "주방"),
        (new Regex("욕실|화장실|bath|toilet|restroom|\\bwc\\b", RegexOptions.IgnoreCase), "화장실"),
        (new Regex("현관|entry|foyer", RegexOptions.IgnoreCase), "현관"),
        (new Regex("발코니|베란다|balcony", RegexOptions.IgnoreCase), "발코니"),
        (new Regex("다용도|세탁|utility|laundry", RegexOptions.IgnoreCase), "다용도실"),
        (new Regex("드레스|옷방|dress|closet", RegexOptions.IgnoreCase), "드레스룸"),
    ];

    // 세대가 아닌 비주거 공간의 이름 → 공간종류 (결정 D-39)
    private static readonly (Regex Pattern, string Type)[] BusinessRules =
    [
        (new Regex("근생|근린|상가|점포|retail|shop|\\bstore\\b", RegexOptions.IgnoreCase), "근생"),
        (new Regex("사무|office", RegexOptions.IgnoreCase), "사무실"),
    ];

    // 공간 안의 기구 · 가구 이름으로 알 수 있는 것. 주방 싱크대 · 식기세척기도 위생기구라서 이름으로 가른다
    private static readonly Regex BathFixture =
        new("toilet|water ?closet|\\bwc\\b|urinal|bath|\\btub\\b|shower|변기|욕조|샤워", RegexOptions.IgnoreCase);
    private static readonly Regex KitchenFixture =
        new("kitchen|sink|dishwasher|\\brange\\b|stove|cooktop|\\boven\\b|refrigerator|싱크|주방|식기|레인지|오븐|냉장고", RegexOptions.IgnoreCase);
    private static readonly Regex BedFurniture = new("\\bbed|침대", RegexOptions.IgnoreCase);
    private static readonly Regex WardrobeFurniture = new("wardrobe|closet|옷장|드레스", RegexOptions.IgnoreCase);
    private static readonly Regex ElevatorEquipment = new("elevator|엘리베이터|승강기|\\be/?v\\b", RegexOptions.IgnoreCase);

    /// <summary>공용부 이름이면 그 공간종류, 아니면 null</summary>
    public static string? CommonTypeOf(string roomName) =>
        CommonRules.FirstOrDefault(r => r.Pattern.IsMatch(roomName)).Type;

    /// <summary>세대 안 실 이름이면 그 공간종류, 아니면 null</summary>
    public static string? RoomTypeOf(string roomName) =>
        RoomRules.FirstOrDefault(r => r.Pattern.IsMatch(roomName)).Type;

    /// <summary>이름으로 아는 공간종류. 모르면 기타</summary>
    public static string TypeOf(string roomName) =>
        CommonTypeOf(roomName) ?? RoomTypeOf(roomName) ?? BusinessRules.FirstOrDefault(r => r.Pattern.IsMatch(roomName)).Type ?? "기타";

    /// <summary>패밀리 · 유형 이름에서 공간의 단서를 읽는다</summary>
    public static SpaceFlags FlagsOf(string familyAndType) => new(
        BathFixture.IsMatch(familyAndType),
        KitchenFixture.IsMatch(familyAndType),
        BedFurniture.IsMatch(familyAndType),
        WardrobeFurniture.IsMatch(familyAndType),
        ElevatorEquipment.IsMatch(familyAndType));

    public static bool IsKnown(string type) => All.Contains(type);

    /// <summary>레벨 이름에서 층 표시를 만든다. "L3" → "3층", "L1 - Block 35" → "1층"</summary>
    public static string FloorLabel(string levelName)
    {
        Match m = Regex.Match(levelName, "\\d+");
        return m.Success ? $"{m.Value}층" : levelName;
    }

    public static bool HasHangul(string s) => s.Any(c => c >= 0xAC00 && c <= 0xD7A3);
}
