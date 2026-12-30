using ScoreHistory.Api.Controllers;
using ScoreHistory.Api.Services;
using Xunit;

namespace ScoreHistory.Api.Tests;

public class StatsAndExchangeTests
{
    [Fact]
    public void Cumulative_win_rate_ignores_draws()
    {
        var points = WinRateMath.Cumulative(
        [
            new(new DateTime(2026, 1, 1, 0, 0, 0, DateTimeKind.Utc), true),
            new(new DateTime(2026, 1, 2, 0, 0, 0, DateTimeKind.Utc), null),
            new(new DateTime(2026, 1, 3, 0, 0, 0, DateTimeKind.Utc), false)
        ]);

        Assert.Equal(3, points.Count);
        Assert.Equal(100, points[1].WinRate);
        Assert.Equal(50, points[2].WinRate);
        Assert.Equal(1, points[2].Draws);
    }

    [Fact]
    public void Best_streak_resets_on_loss_or_draw()
    {
        Assert.Equal(5, WinRateMath.BestWinStreak([true, true, true, true, true, false, true]));
        Assert.Equal(2, WinRateMath.BestWinStreak([true, true, null, true]));
    }

    [Fact]
    public void Parses_sets_including_incomplete_scores()
    {
        var sets = ScoreSets.Parse("6-4 3-2 [10-6]");
        Assert.Equal(3, sets.Count);
        Assert.Equal(("Set 1", 6, 4), (sets[0].Label, sets[0].Mine, sets[0].Theirs));
        Assert.Equal(("Set 2", 3, 2), (sets[1].Label, sets[1].Mine, sets[1].Theirs));
        Assert.Equal("Tie-break", sets[2].Label);
    }

    [Fact]
    public void Set_tiebreak_stays_on_the_set_and_super_tiebreak_is_its_own_set()
    {
        var sets = ScoreSets.Parse("6-4 7-6(7-4) [10-8]");
        Assert.Equal(3, sets.Count);
        Assert.Equal(("Set 2", 7, 6, 7, 4), (sets[1].Label, sets[1].Mine, sets[1].Theirs, sets[1].TiebreakMine, sets[1].TiebreakTheirs));
        Assert.Equal(("Tie-break", 10, 8), (sets[2].Label, sets[2].Mine, sets[2].Theirs));
        Assert.Null(sets[2].TiebreakMine);

        var shorthand = ScoreSets.Parse("7-6(5)");
        Assert.Single(shorthand);
        Assert.Equal((7, 6, 7, 5), (shorthand[0].Mine, shorthand[0].Theirs, shorthand[0].TiebreakMine, shorthand[0].TiebreakTheirs));
    }

    [Fact]
    public void Effective_surface_falls_back_to_court_and_stays_optional()
    {
        Assert.Equal("Saibro", Surfaces.Effective(null, "Saibro"));
        Assert.Equal("Areia", Surfaces.Effective("areia", "Saibro"));
        Assert.Null(Surfaces.Effective(null, ""));
        Assert.Null(Surfaces.Effective("  ", null));
    }

    [Fact]
    public void Import_accepts_incomplete_score_and_reports_bad_rows()
    {
        var csv = """
            data,adversario,placar,resultado,esporte,superficie
            2026-03-01,Ana,4-1,V,Tênis,Saibro
            2026-03-02,,6-4,V,Tênis,Saibro
            2026-03-03,Bia,abc,V,Tênis,
            """;
        var (ok, issues) = MatchExchange.Validate(MatchExchange.ReadRows(MatchExchange.ParseCsv(csv)), _ => true);
        Assert.Single(ok);
        Assert.Equal("Ana", ok[0].OpponentName);
        Assert.Equal("4-1", ok[0].Score);
        Assert.True(ok[0].Won);
        Assert.Equal(2, issues.Count);
    }

    [Fact]
    public void Import_reads_optional_effort_with_comma_kilometers()
    {
        var csv = """
            data,adversario,placar,resultado,duracao_min,distancia_km,kcal
            2026-03-01,Ana,6-4,V,85,"3,2",540
            """;
        var (ok, issues) = MatchExchange.Validate(MatchExchange.ReadRows(MatchExchange.ParseCsv(csv)), _ => true);
        Assert.Empty(issues);
        Assert.Equal(85, ok[0].DurationMinutes);
        Assert.Equal(3.2m, ok[0].DistanceKm);
        Assert.Equal(540, ok[0].Calories);
    }

    [Fact]
    public void Import_reads_optional_heart_rate_and_rejects_out_of_range()
    {
        var csv = """
            data,adversario,placar,resultado,fc_media
            2026-03-01,Ana,6-4,V,142
            2026-03-02,Lia,6-4,V,20
            """;
        var (ok, issues) = MatchExchange.Validate(MatchExchange.ReadRows(MatchExchange.ParseCsv(csv)), _ => true);
        Assert.Equal(142, ok[0].AvgHeartRate);
        Assert.Single(issues);
        Assert.Equal("Frequência cardíaca inválida.", issues[0].Message);
    }

    [Fact]
    public void Xlsx_roundtrip_keeps_header_and_values()
    {
        var table = new List<string[]>
        {
            MatchExchange.Header.Split(','),
            new[] { "2026-04-02", "Carlos", "6-3", "D", "Padel", "", "Lia", "Rui", "" }
        };
        var bytes = MatchExchange.ToXlsx(table);
        var read = MatchExchange.ReadTable("partidas.xlsx", bytes);
        Assert.Equal("adversario", read[0][1]);
        Assert.Equal("Carlos", read[1][1]);
        Assert.Equal("6-3", read[1][2]);
    }

    [Fact]
    public void Default_goal_title_is_portuguese()
    {
        Assert.Equal("8 vitórias neste mês", GoalRules.DefaultTitle(GoalRules.Wins, 8, GoalRules.Month));
        var (start, end) = GoalRules.Window(GoalRules.Month, new DateTime(2026, 6, 15, 15, 0, 0, DateTimeKind.Utc));
        Assert.True(end > start);
        Assert.Equal(TimeSpan.FromDays(30), end - start);
    }

    [Fact]
    public void Stats_range_dates_use_Sao_Paulo_days()
    {
        var (start, end) = StatsController.ResolveWindow(
            "range",
            new DateTime(2026, 12, 28),
            new DateTime(2026, 12, 30));

        Assert.Equal(new DateTime(2026, 12, 28, 3, 0, 0, DateTimeKind.Utc), start);
        Assert.Equal(new DateTime(2026, 12, 31, 3, 0, 0, DateTimeKind.Utc), end);
    }
}
