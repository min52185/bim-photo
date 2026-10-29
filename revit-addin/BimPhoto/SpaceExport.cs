using System;
using System.Collections.Generic;
using System.Globalization;
using System.Linq;
using System.Text.Encodings.Web;
using System.Text.Json;
using System.Text.Json.Serialization;
using Autodesk.Revit.DB;
using Autodesk.Revit.DB.Architecture;

namespace BimPhoto;

/// <summary>
/// 공간 목록 내보내기 (R-11, 데이터 형식 11장). 관리자 웹 "공간 등록"(A-01)이 읽는 파일을 만든다.
/// 서버 함수 register_spaces가 거부할 Room(동 없음 · 번호 겹침 등)은 미리 빼고 이유를 보여준다.
/// 모델은 읽기만 한다 (결정 D-05)
/// </summary>
internal static class SpaceExport
{
    public const string Format = "bim-photo/spaces@1";

    private static readonly JsonSerializerOptions JsonOptions = new()
    {
        WriteIndented = true,
        // 한글 · '+'(시각)를 \uXXXX로 바꾸지 않아 파일을 열어봐도 읽힌다. HTML에 넣는 값이 아니라 괜찮다
        Encoder = JavaScriptEncoder.UnsafeRelaxedJsonEscaping,
    };

    public static SpaceExportPlan Collect(Document doc)
    {
        var plan = new SpaceExportPlan { SiteCode = SpaceInfo.SiteCodeOf(doc) };
        var candidates = new List<(SpaceRow Row, double Elevation)>();

        foreach (Room room in new FilteredElementCollector(doc).OfCategory(BuiltInCategory.OST_Rooms).OfType<Room>())
        {
            // 배치되지 않았거나 둘러싸이지 않은 Room은 원래 넣지 않는다 (데이터 형식 11장)
            if (room.Location is null || room.Area <= 0)
            {
                plan.Unplaced++;
                continue;
            }

            SpaceInfo s = SpaceInfo.Of(room);
            string label = $"{s.RoomNumber} {s.Name}".Trim();
            if (s.BuildingCode.Length == 0)
            {
                plan.NoBuilding.Add(label);
                continue;
            }
            if (s.RoomNumber.Length == 0 || s.Name.Length == 0)
            {
                plan.NoNumberOrName.Add($"{label} (id {room.Id.Value})");
                continue;
            }

            double m2 = UnitUtils.ConvertFromInternalUnits(room.Area, UnitTypeId.SquareMeters);
            var row = new SpaceRow(s.BuildingCode, s.RoomNumber, s.Name, s.Level, s.Unit, s.SpaceType,
                                   Math.Round(m2, 2), room.UniqueId);
            candidates.Add((row, room.Level?.Elevation ?? 0));
        }

        // 같은 동에 같은 Room 번호가 있으면 서버가 파일 전체를 거부하므로 둘 다 뺀다
        var duplicated = candidates
            .GroupBy(c => (c.Row.BuildingCode, c.Row.RoomNumber))
            .Where(g => g.Count() > 1)
            .ToList();
        foreach (var g in duplicated)
            plan.Duplicates.Add($"{g.Key.BuildingCode}동 {g.Key.RoomNumber} ({g.Count()}개)");
        var duplicatedKeys = duplicated.Select(g => g.Key).ToHashSet();

        plan.Rows = candidates
            .Where(c => !duplicatedKeys.Contains((c.Row.BuildingCode, c.Row.RoomNumber)))
            .OrderBy(c => c.Row.BuildingCode, StringComparer.Ordinal)
            .ThenBy(c => c.Elevation)
            .ThenBy(c => c.Row.RoomNumber, StringComparer.Ordinal)
            .Select(c => c.Row)
            .ToList();
        return plan;
    }

    public static string ToJson(SpaceExportPlan plan, string modelName, DateTimeOffset exportedAt)
    {
        var file = new SpaceFile(
            Format,
            plan.SiteCode,
            modelName,
            exportedAt.ToString("yyyy-MM-dd'T'HH:mm:sszzz", CultureInfo.InvariantCulture),
            plan.Rows);
        return JsonSerializer.Serialize(file, JsonOptions);
    }
}

internal sealed class SpaceExportPlan
{
    public string SiteCode { get; init; } = "";
    public List<SpaceRow> Rows { get; set; } = [];

    // 빼는 Room
    public int Unplaced { get; set; }
    public List<string> NoBuilding { get; } = [];
    public List<string> NoNumberOrName { get; } = [];
    public List<string> Duplicates { get; } = [];

    public int Skipped => NoBuilding.Count + NoNumberOrName.Count + Duplicates.Count;

    /// <summary>확인 창 본문 — 동별 개수와 참고 사항</summary>
    public string Summary()
    {
        var lines = Rows
            .GroupBy(r => r.BuildingCode)
            .Select(g => $"{g.Key}동 — 공간 {g.Count()}개 (호가 있는 공간 {g.Count(r => r.Unit.Length > 0)}개)")
            .ToList();

        int noType = Rows.Count(r => r.SpaceType.Length == 0);
        if (noType > 0)
            lines.Add($"\n공간종류가 빈 공간 {noType}개는 모델 준비를 하지 않은 Room입니다. 그대로 등록해도 됩니다.");
        if (Unplaced > 0)
            lines.Add($"배치되지 않았거나 둘러싸이지 않은 Room {Unplaced}개는 넣지 않습니다.");
        if (Skipped > 0)
            lines.Add($"\n서버가 받지 않는 Room {Skipped}개를 뺐습니다. 아래 [자세히]를 누르면 목록이 보입니다.");
        return string.Join("\n", lines);
    }

    /// <summary>뺀 Room 목록 (확인 창의 펼침 칸)</summary>
    public string SkippedDetails()
    {
        var parts = new List<string>();
        Add("동 정보 없음 — Room의 현장사진_동이나 프로젝트 정보의 건물 이름을 넣으세요", NoBuilding);
        Add("같은 동에 Room 번호가 겹침 — 번호를 고치면 들어갑니다", Duplicates);
        Add("번호나 이름이 비어 있음", NoNumberOrName);
        return string.Join("\n\n", parts);

        void Add(string title, List<string> items)
        {
            if (items.Count == 0)
                return;
            const int max = 10;
            string more = items.Count > max ? $"\n외 {items.Count - max}개" : "";
            parts.Add($"{title} ({items.Count}개)\n" + string.Join("\n", items.Take(max).Select(i => "· " + i)) + more);
        }
    }
}

/// <summary>파일 한 줄 = 공간 하나. 필드 이름은 데이터 형식 11장 그대로</summary>
internal sealed record SpaceRow(
    [property: JsonPropertyName("building_code")] string BuildingCode,
    [property: JsonPropertyName("room_number")] string RoomNumber,
    [property: JsonPropertyName("name")] string Name,
    [property: JsonPropertyName("level")] string Level,
    [property: JsonPropertyName("unit")] string Unit,
    [property: JsonPropertyName("space_type")] string SpaceType,
    [property: JsonPropertyName("area_m2")] double AreaM2,
    [property: JsonPropertyName("revit_unique_id")] string RevitUniqueId);

internal sealed record SpaceFile(
    [property: JsonPropertyName("format")] string Format,
    [property: JsonPropertyName("site_code")] string SiteCode,
    [property: JsonPropertyName("model")] string Model,
    [property: JsonPropertyName("exported_at")] string ExportedAt,
    [property: JsonPropertyName("spaces")] IReadOnlyList<SpaceRow> Spaces);
