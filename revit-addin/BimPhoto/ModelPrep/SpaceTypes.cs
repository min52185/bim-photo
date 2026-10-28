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
        "복도", "계단실", "엘리베이터홀", "기계실", "주차장", "기타",
    ];

    // 공용부로 보는 이름 → 공간종류
    private static readonly (Regex Pattern, string Type)[] CommonRules =
    [
        (new Regex("corridor|복도|hallway|vestibule|전실", RegexOptions.IgnoreCase), "복도"),
        (new Regex("stair|계단", RegexOptions.IgnoreCase), "계단실"),
        (new Regex("elev|엘리베이터|승강", RegexOptions.IgnoreCase), "엘리베이터홀"),
        (new Regex("machine|mech|기계", RegexOptions.IgnoreCase), "기계실"),
        (new Regex("parking|garage|주차", RegexOptions.IgnoreCase), "주차장"),
        (new Regex("lobby|로비|hall\\b|홀", RegexOptions.IgnoreCase), "기타"),
    ];

    /// <summary>공용부 이름이면 그 공간종류, 아니면 null</summary>
    public static string? CommonTypeOf(string roomName) =>
        CommonRules.FirstOrDefault(r => r.Pattern.IsMatch(roomName)).Type;

    public static bool IsKnown(string type) => All.Contains(type);

    /// <summary>레벨 이름에서 층 표시를 만든다. "L3" → "3층", "L1 - Block 35" → "1층"</summary>
    public static string FloorLabel(string levelName)
    {
        Match m = Regex.Match(levelName, "\\d+");
        return m.Success ? $"{m.Value}층" : levelName;
    }

    public static bool HasHangul(string s) => s.Any(c => c >= 0xAC00 && c <= 0xD7A3);
}
