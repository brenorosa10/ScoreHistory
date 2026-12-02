namespace ScoreHistory.Api.Services;

public static class GoalRules
{
    public const string Matches = "matches";
    public const string Wins = "wins";
    public const string Month = "month";
    public const string Year = "year";
    public const string All = "all";

    public static string? NormalizeMetric(string? value) => value?.Trim().ToLowerInvariant() switch
    {
        Matches or "partidas" => Matches,
        Wins or "vitorias" or "vitórias" => Wins,
        _ => null
    };

    public static string? NormalizePeriod(string? value) => value?.Trim().ToLowerInvariant() switch
    {
        Month or "mes" or "mês" => Month,
        Year or "ano" => Year,
        All or "total" => All,
        _ => null
    };

    public static string DefaultTitle(string metric, int target, string period)
    {
        var what = metric == Wins ? (target == 1 ? "vitória" : "vitórias") : (target == 1 ? "partida" : "partidas");
        var when = period switch
        {
            Month => "neste mês",
            Year => "neste ano",
            _ => "no total"
        };
        return $"{target} {what} {when}";
    }

    public static (DateTime Start, DateTime End) Window(string period, DateTime nowUtc)
    {
        var zone = Brazil();
        var local = TimeZoneInfo.ConvertTimeFromUtc(DateTime.SpecifyKind(nowUtc, DateTimeKind.Utc), zone);
        var startLocal = period switch
        {
            Month => new DateTime(local.Year, local.Month, 1),
            Year => new DateTime(local.Year, 1, 1),
            _ => DateTime.MinValue
        };
        var endLocal = period switch
        {
            Month => startLocal.AddMonths(1),
            Year => startLocal.AddYears(1),
            _ => DateTime.MaxValue
        };
        if (period == All)
        {
            return (DateTime.SpecifyKind(DateTime.MinValue, DateTimeKind.Utc), DateTime.SpecifyKind(DateTime.MaxValue, DateTimeKind.Utc));
        }

        var start = TimeZoneInfo.ConvertTimeToUtc(DateTime.SpecifyKind(startLocal, DateTimeKind.Unspecified), zone);
        var end = TimeZoneInfo.ConvertTimeToUtc(DateTime.SpecifyKind(endLocal, DateTimeKind.Unspecified), zone);
        return (start, end);
    }

    public static TimeZoneInfo Brazil()
    {
        try
        {
            return TimeZoneInfo.FindSystemTimeZoneById("America/Sao_Paulo");
        }
        catch (TimeZoneNotFoundException)
        {
            return TimeZoneInfo.CreateCustomTimeZone("BRT", TimeSpan.FromHours(-3), "BRT", "BRT");
        }
    }
}
