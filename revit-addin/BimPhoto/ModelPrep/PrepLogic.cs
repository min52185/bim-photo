using System;
using System.Collections.Generic;
using System.Linq;
using System.Text.RegularExpressions;

namespace BimPhoto.ModelPrep;

// 모델 준비의 판단 규칙 (결정 D-30). Revit API를 쓰지 않아 Revit 없이 시험할 수 있다

public readonly record struct PlanPoint(double X, double Y);

/// <summary>공간 안에 있는 기구 · 가구로 알 수 있는 것</summary>
public readonly record struct SpaceFlags(bool Bath, bool Kitchen, bool Bed, bool Wardrobe, bool Elevator = false, bool Stair = false)
{
    public static SpaceFlags operator |(SpaceFlags a, SpaceFlags b) =>
        new(a.Bath || b.Bath, a.Kitchen || b.Kitchen, a.Bed || b.Bed, a.Wardrobe || b.Wardrobe, a.Elevator || b.Elevator, a.Stair || b.Stair);
}

/// <summary>세대 안 공간 하나. 세대 Room에 남는 영역도, 새로 나뉜 영역도 이것으로 다룬다</summary>
public sealed class SpacePart
{
    public double AreaM2 { get; init; }
    public SpaceFlags Flags { get; init; }
    public bool HasDoor { get; init; } = true;
    public PlanPoint Center { get; init; }
    public List<PlanPoint> Outline { get; init; } = [];

    // 이름 추정 결과
    public string Name { get; set; } = "";
    public string SpaceType { get; set; } = "";
    public string Note { get; set; } = "";
}

public static class PlanGeometry
{
    /// <summary>점이 Room 경계 안에 있는지. 경계선을 몇 번 넘는지로 보므로 안쪽 구멍(기둥 등)도 맞게 처리된다</summary>
    public static bool Contains(IEnumerable<List<PlanPoint>> loops, double x, double y)
    {
        bool inside = false;
        foreach (List<PlanPoint> loop in loops)
        {
            for (int i = 0, j = loop.Count - 1; i < loop.Count; j = i++)
            {
                PlanPoint a = loop[i], b = loop[j];
                if ((a.Y > y) != (b.Y > y) && x < (b.X - a.X) * (y - a.Y) / (b.Y - a.Y) + a.X)
                    inside = !inside;
            }
        }
        return inside;
    }

    private static double SignedArea(List<PlanPoint> loop)
    {
        double sum = 0;
        for (int i = 0, j = loop.Count - 1; i < loop.Count; j = i++)
            sum += loop[j].X * loop[i].Y - loop[i].X * loop[j].Y;
        return sum / 2;
    }

    /// <summary>바깥 경계 — 면적이 가장 큰 고리</summary>
    public static List<PlanPoint> Outer(IEnumerable<List<PlanPoint>> loops) =>
        loops.OrderByDescending(l => Math.Abs(SignedArea(l))).FirstOrDefault() ?? [];

    public static PlanPoint Center(List<PlanPoint> loop)
    {
        if (loop.Count == 0)
            return new PlanPoint(0, 0);
        double area = SignedArea(loop);
        if (Math.Abs(area) < 1e-9)
            return new PlanPoint(loop.Average(p => p.X), loop.Average(p => p.Y));
        double cx = 0, cy = 0;
        for (int i = 0, j = loop.Count - 1; i < loop.Count; j = i++)
        {
            double cross = loop[j].X * loop[i].Y - loop[i].X * loop[j].Y;
            cx += (loop[j].X + loop[i].X) * cross;
            cy += (loop[j].Y + loop[i].Y) * cross;
        }
        return new PlanPoint(cx / (6 * area), cy / (6 * area));
    }

    public static double Distance(PlanPoint a, PlanPoint b) => Math.Sqrt(Math.Pow(a.X - b.X, 2) + Math.Pow(a.Y - b.Y, 2));
}

/// <summary>나뉜 영역의 소속 (결정 D-30). 숫자는 Room 요소 번호</summary>
public static class SpaceOwnership
{
    public sealed record Result(Dictionary<long, long> Owner, Dictionary<long, List<long>> Undecided, List<long> Ignored);

    /// <param name="regions">빈 영역</param>
    /// <param name="units">세대 Room</param>
    /// <param name="inside">나누기 전 세대 Room 안에 있던 영역 → 그 세대</param>
    /// <param name="links">문으로 이어진 Room끼리</param>
    public static Result Resolve(
        IEnumerable<long> regions, ICollection<long> units,
        IReadOnlyDictionary<long, long> inside, IReadOnlyDictionary<long, HashSet<long>> links)
    {
        var owner = new Dictionary<long, long>();
        var undecided = new Dictionary<long, List<long>>();
        var ignored = new List<long>();
        var regionSet = regions.ToHashSet();

        foreach (long region in regionSet)
        {
            if (inside.TryGetValue(region, out long unit))
            {
                owner[region] = unit;
                continue;
            }

            // 위치로 못 정한 영역 — 소속이 정해지지 않은 빈 영역을 지나 어느 세대까지 문으로 닿는지 본다
            var reached = new HashSet<long>();
            var seen = new HashSet<long> { region };
            var queue = new Queue<long>([region]);
            while (queue.Count > 0)
            {
                if (!links.TryGetValue(queue.Dequeue(), out var next))
                    continue;
                foreach (long n in next)
                {
                    if (!seen.Add(n))
                        continue;
                    if (units.Contains(n))
                        reached.Add(n);
                    else if (inside.TryGetValue(n, out long through))
                        reached.Add(through);
                    else if (regionSet.Contains(n))
                        queue.Enqueue(n);
                }
            }

            if (reached.Count == 1)
                owner[region] = reached.First();
            else if (reached.Count > 1)
                undecided[region] = reached.OrderBy(id => id).ToList();
            else
                ignored.Add(region);
        }
        return new Result(owner, undecided, ignored);
    }
}

/// <summary>이미 있는 Room 이름에서 호 · 공간종류를 읽는다. 이름과 번호는 바꾸지 않는다 (결정 D-39)</summary>
public static class RoomNames
{
    public sealed record Reading(string Unit, string SpaceType);

    // 102(근생) · 102 근생 · 102호 · 102호 거실 · 101동 308호 욕실. 사무실1-1 · 1층 복도 · 화장실(남)은 호가 아니다
    private static readonly Regex UnitFirst = new(
        "^(?:\\d+동\\s*)?([A-Za-z]?\\d{2,5})(?:호)?(?:\\s*[(（]\\s*(.*?)\\s*[)）]|\\s+(.+))?$");

    public static Reading Read(string name, string number)
    {
        string trimmed = name.Trim();
        Match m = UnitFirst.Match(trimmed);
        if (!m.Success)
            return new Reading(UnitLayout.UnitFromNumber(number), SpaceTypes.TypeOf(trimmed));
        string rest = m.Groups[2].Success ? m.Groups[2].Value : m.Groups[3].Value;
        return new Reading(m.Groups[1].Value, SpaceTypes.TypeOf(rest));
    }
}

/// <summary>
/// 위아래로 겹치는 자리 (결정 D-31). 다른 레벨의 Room이 이미 덮고 있는 빈 영역은 Room 없는 공간이 아니다.
/// 한 층에 레벨이 여러 개인 모델(L1 - Block 35 · 37 · 43)은 같은 계단실이 레벨마다 빈 영역으로 잡히고,
/// 층고가 높은 아래층 공간의 위쪽(Open to below)도 빈 영역으로 잡힌다. 그대로 만들면 "룸 체적이 겹칩니다" 경고가 난다
/// </summary>
public static class StackedLevels
{
    public const double NearFt = 4.0;   // 이보다 가까운 레벨은 같은 층의 다른 레벨이다 (약 1.2m)
    private const double ProbeLiftFt = 1.0;

    public static bool Near(double levelZ, double otherZ) => Math.Abs(levelZ - otherZ) <= NearFt;

    /// <summary>
    /// 다른 레벨 Room이 이 층 자리를 덮는지 볼 높이(ft). 아래에서 올라온 Room은 이 층 바닥 조금 위,
    /// 가까운 위 레벨의 Room은 그 Room 바닥 조금 위에서 본다. 진짜 위층이거나 이 층까지 오지 않으면 null
    /// </summary>
    public static double? ProbeZ(double levelZ, double roomBaseZ, double roomTopZ)
    {
        double z = roomBaseZ <= levelZ + ProbeLiftFt ? levelZ + ProbeLiftFt
                 : roomBaseZ - levelZ <= NearFt ? roomBaseZ + ProbeLiftFt
                 : double.NaN;
        return double.IsNaN(z) || z >= roomTopZ ? null : z;
    }
}

/// <summary>
/// Room 없는 공간의 이름과 번호 (결정 D-31). 영역 안의 아는 문자 → 내용물 → 모르는 문자 순서로 찾고, 모르면 null.
/// 모르는 문자는 도면 메모(Polished Concrete · Baby Changing Table 등)일 때가 많아 꺼 둔다 (Sure = false)
/// </summary>
public static class EmptySpaceNames
{
    /// <param name="Sure">미리보기에서 처음부터 켤지. 아는 문자나 내용물로 찾았을 때만</param>
    public sealed record Guess(string Name, string SpaceType, string Key, string Note, bool Sure = true);

    private const int MaxNameLength = 20;
    private const double MaxContentsAreaM2 = 100;   // 이보다 넓으면 계단 하나가 지나가도 계단실이 아니다

    // 벽 재료 표시(4"ALC) · 치수 · 계단 방향처럼 공간 이름이 아닌 글자
    private static readonly Regex NotAName =
        new("^[\\d\\s.,+\\-±'\"]*(ALC|BL|B|블럭|블록|UP|DN)?$", RegexOptions.IgnoreCase);

    // 아래층이 뚫린 곳의 표시. 바닥이 없어 공간이 아니다
    private static readonly Regex OpenBelow =
        new("open\\s*to\\s*(below|above)|\\bvoid\\b|보이드|상부\\s*오픈|하부\\s*오픈|^오픈$|뚫림", RegexOptions.IgnoreCase);

    public static Guess? Of(IEnumerable<string> texts, SpaceFlags flags, double areaM2 = 0)
    {
        var names = texts.Select(t => t.Trim()).Where(t => t.Length is > 0 and <= MaxNameLength && !NotAName.IsMatch(t)).ToList();
        if (names.FirstOrDefault(OpenBelow.IsMatch) is { } open)
            return new Guess("", "기타", "공간", $"도면에 \"{open}\" 표시 — 아래층이 뚫린 곳이라 공간이 아닙니다", Sure: false);
        return names.Select(Known).FirstOrDefault(g => g is not null)
            ?? (areaM2 <= MaxContentsAreaM2 ? ByContents(flags) : null)
            ?? (names.Count > 0
                ? new Guess(names[0], "기타", names[0], $"도면 문자 \"{names[0]}\"만 찾음 — 공간 이름이면 공간종류를 고르고 켜세요", Sure: false)
                : null);
    }

    // 뜻을 아는 글자. 약자는 점과 공백을 빼고 본다 (P.D → PD)
    private static Guess? Known(string text)
    {
        string compact = Regex.Replace(text, "[\\s.]", "").ToUpperInvariant();
        string note = $"도면 문자 \"{text}\"로 찾음";
        if (compact.Contains("EPS"))
            return new Guess("EPS실", "EPS실", "EPS", note);
        if (compact.Contains("TPS"))
            return new Guess("TPS실", "TPS실", "TPS", note);
        if (compact.Contains("PD") || compact == "AD")
            return new Guess("PD실", "PD실", "PD", note);
        string? type = SpaceTypes.CommonTypeOf(text) ?? SpaceTypes.RoomTypeOf(text);
        return type is null ? null : new Guess(text, type, text, note);
    }

    private static Guess? ByContents(SpaceFlags flags) =>
        flags.Stair ? new Guess("계단실", "계단실", "계단실", "계단이 있어 계단실로 추정")
        : flags.Elevator ? new Guess("엘리베이터", "엘리베이터홀", "EV", "승강기가 있어 엘리베이터로 추정")
        : flags.Bath ? new Guess("화장실", "화장실", "화장실", "변기 · 욕조 · 샤워가 있어 화장실로 추정")
        : flags.Kitchen ? new Guess("주방", "주방", "주방", "싱크대가 있어 주방으로 추정")
        : null;

    /// <summary>번호에 쓸 층 표시. "지상 1층" → 1F, "지하2층" → B2, "L3" → 3F, "옥탑1층" → PH1, 숫자가 없으면 이름 그대로</summary>
    public static string FloorCode(string levelName)
    {
        Match number = Regex.Match(levelName, "\\d+");
        if (!number.Success)
            return Regex.Replace(levelName, "\\s", "");
        if (Regex.IsMatch(levelName, "옥탑|roof|^\\s*ph", RegexOptions.IgnoreCase))
            return $"PH{number.Value}";
        return Regex.IsMatch(levelName, "지하|basement|^\\s*b", RegexOptions.IgnoreCase) ? $"B{number.Value}" : $"{number.Value}F";
    }

    /// <summary>{층}-{이름}-{두 자리}. 쓴 번호는 used에 넣는다</summary>
    public static string Number(string levelName, string key, HashSet<string> used)
    {
        string prefix = $"{FloorCode(levelName)}-{Regex.Replace(key, "[\\s/\\\\]", "")}";
        int next = 1;
        string number;
        do { number = $"{prefix}-{next++:00}"; } while (used.Contains(number));
        used.Add(number);
        return number;
    }
}

/// <summary>세대 안 공간의 순서 · 이름 · 타입 (결정 D-30)</summary>
public static class UnitLayout
{
    private const double AreaTieM2 = 0.3;
    private const double AreaToleranceRatio = 0.005;  // Snowdon에서 같은 세대는 0.2% 안, 다른 평면은 1% 이상 차이 남
    private const double MinBedroomM2 = 5.0;
    private const double MinApplyM2 = 1.5;

    /// <summary>번호를 매기는 순서. 거실 → 욕실 → 나머지. 면적이 같으면 거실에서 가까운 순이라 대칭 세대에서도 같다</summary>
    public static List<SpacePart> Ordered(IEnumerable<SpacePart> parts)
    {
        var all = parts.ToList();
        if (all.Count == 0)
            return all;
        SpacePart living = all.OrderByDescending(p => p.AreaM2).First();
        var rest = all.Where(p => p != living).ToList();

        var ordered = new List<SpacePart> { living };
        ordered.AddRange(ByArea(rest.Where(p => p.Flags.Bath), living));
        ordered.AddRange(ByArea(rest.Where(p => !p.Flags.Bath), living));
        return ordered;
    }

    private static IEnumerable<SpacePart> ByArea(IEnumerable<SpacePart> parts, SpacePart living)
    {
        var sorted = parts.OrderByDescending(p => p.AreaM2).ToList();
        var result = new List<SpacePart>();
        for (int i = 0; i < sorted.Count;)
        {
            int end = i + 1;
            while (end < sorted.Count && sorted[end - 1].AreaM2 - sorted[end].AreaM2 <= AreaTieM2)
                end++;
            result.AddRange(sorted.GetRange(i, end - i).OrderBy(p => PlanGeometry.Distance(p.Center, living.Center)));
            i = end;
        }
        return result;
    }

    /// <summary>순서대로 놓인 공간에 이름 · 공간종류를 붙인다. 첫 공간은 거실</summary>
    public static void Name(List<SpacePart> ordered)
    {
        int baths = ordered.Skip(1).Count(p => p.Flags.Bath), bathNo = 0;
        int bedrooms = ordered.Skip(1).Count(IsBedroom), bedNo = 0;

        for (int i = 0; i < ordered.Count; i++)
        {
            SpacePart p = ordered[i];
            (p.Name, p.SpaceType, p.Note) =
                i == 0 ? ("거실", "거실", "")
                : p.Flags.Bath ? (baths > 1 ? $"욕실{++bathNo}" : "욕실", "화장실", "변기 · 욕조 · 샤워가 있어 화장실로 추정")
                : p.Flags.Kitchen ? ("주방", "주방", "싱크대가 있어 주방으로 추정")
                : p.Flags.Wardrobe ? ("드레스룸", "드레스룸", "옷장이 있어 드레스룸으로 추정")
                : IsBedroom(p) ? (bedrooms > 1 ? $"침실{++bedNo}" : "침실", "침실", p.Flags.Bed ? "침대가 있어 침실로 추정" : "면적으로 추정 — 확인하세요")
                : ("공간", "기타", "이름 · 공간종류를 확인하세요");

            if (!p.HasDoor)
                p.Note = "문이 없는 공간 — 샤프트일 수 있어 꺼 둠. 필요하면 켜세요";
        }
    }

    private static bool IsBedroom(SpacePart p) =>
        !p.Flags.Bath && !p.Flags.Kitchen && !p.Flags.Wardrobe && (p.Flags.Bed || p.AreaM2 >= MinBedroomM2);

    /// <summary>기본으로 적용할 공간인지. 아주 작거나 문이 없는 영역은 꺼 둔다</summary>
    public static bool ApplyByDefault(SpacePart p) => p.AreaM2 >= MinApplyM2 && p.HasDoor;

    /// <summary>같은 타입인지 — 공간 수, 순서대로 공간별 면적과 욕실 여부가 같다</summary>
    public static bool SameType(IReadOnlyList<SpacePart> a, IReadOnlyList<SpacePart> b)
    {
        if (a.Count != b.Count)
            return false;
        for (int i = 0; i < a.Count; i++)
        {
            double tolerance = Math.Max(AreaTieM2, Math.Max(a[i].AreaM2, b[i].AreaM2) * AreaToleranceRatio);
            if (Math.Abs(a[i].AreaM2 - b[i].AreaM2) > tolerance || a[i].Flags.Bath != b[i].Flags.Bath)
                return false;
        }
        return true;
    }

    /// <summary>세대를 타입으로 묶는다. 세대가 많은 타입부터</summary>
    public static List<List<T>> GroupTypes<T>(IEnumerable<T> units, Func<T, IReadOnlyList<SpacePart>> partsOf)
    {
        var types = new List<List<T>>();
        foreach (T unit in units)
        {
            List<T>? same = types.FirstOrDefault(t => SameType(partsOf(t[0]), partsOf(unit)));
            if (same is null)
                types.Add([unit]);
            else
                same.Add(unit);
        }
        return types.OrderByDescending(t => t.Count).ToList();
    }

    /// <summary>타입 이름 — A, B, … Z, AA, AB</summary>
    public static string TypeCode(int index) =>
        index < 26 ? ((char)('A' + index)).ToString() : TypeCode(index / 26 - 1) + (char)('A' + index % 26);

    /// <summary>실별 Room 번호에서 호를 뽑는다. "301-02" → "301". 규칙에 안 맞으면 빈 문자열</summary>
    public static string UnitFromNumber(string number)
    {
        Match m = Regex.Match(number.Trim(), "^([A-Za-z]?\\d+)[-_. ]\\S+$");
        return m.Success ? m.Groups[1].Value : "";
    }
}
