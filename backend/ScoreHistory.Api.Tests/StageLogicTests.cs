using ScoreHistory.Api.Services;
using Xunit;

namespace ScoreHistory.Api.Tests;

public class StageLogicTests
{
    [Fact]
    public void Group_standings_prefer_head_to_head_then_set_balance()
    {
        var table = TournamentLogic.Standings(2,
        [
            (0, 1, "6-4 6-3", 0)
        ]);
        Assert.Equal(0, table[0].Seed);
        Assert.Equal(2, table[0].SetsFor - table[0].SetsAgainst);
        Assert.Equal(1, table[0].Points);
    }

    [Fact]
    public void Snake_groups_and_cross_knockout()
    {
        var groups = StageLogic.SnakeGroups(6, 2);
        Assert.Equal([0, 1, 1, 0, 0, 1], groups);
        var knockout = StageLogic.Knockout(2, 2);
        Assert.Equal("1A", knockout[0].Home);
        Assert.Equal("2B", knockout[0].Away);
        Assert.Equal("1B", knockout[1].Home);
        Assert.Equal("2A", knockout[1].Away);
        Assert.Equal("Final", knockout[2].Label);
    }

    [Fact]
    public void Suggestion_does_not_place_the_same_player_twice_in_a_slot()
    {
        var busy = new List<HashSet<int>> { new(), new([0]), new() };
        var plan = StageLogic.Suggest(3, courts: 1, slotsPerDay: 2, busy);
        Assert.Equal(3, plan.Count);
        Assert.NotEqual(plan[0].Slot, plan[1].Slot);
    }

    [Fact]
    public void Circuit_points_and_sheet_date_and_super_tiebreak()
    {
        Assert.Equal(100, StageLogic.Points("Campeão", new Dictionary<string, int>()));
        Assert.Equal(0, StageLogic.Points("W.O.", new Dictionary<string, int>()));
        Assert.Equal((19, 10), StageLogic.SheetDate("SEG 1910"));
        Assert.True(StageLogic.SuperTiebreakOk(10, 8));
        Assert.False(StageLogic.SuperTiebreakOk(10, 9));
    }

    [Fact]
    public void Spreadsheet_schedule_parses_withdrawal_note()
    {
        var xlsx = MatchExchange.ToXlsx(
        [
            ["CATEGORIA", "GRUPO", "JOGO", "HORÁRIO", "JOGADOR1", "JOGADOR2", "PLACAR", "VENCEDOR", "OBS"],
            ["50A", "A", "JG1", "16:00", "W. AITA", "R. PENNA", "6x4 6x3", "W. AITA", ""],
            ["50A", "A", "JG2", "18:00", "A. MORTARI", "R. PENNA", "1x0", "A. MORTARI", "desist R. PENNA"]
        ]);
        var rows = StageLogic.ParseSchedule(MatchExchange.ReadTable("etapa.xlsx", xlsx));
        Assert.Equal(2, rows.Count);
        Assert.Equal("desist R. PENNA", rows[1].Note);
        Assert.Equal("16:00", rows[0].Time);
    }
}
