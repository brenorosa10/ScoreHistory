using ScoreHistory.Api.Models;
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

    [Fact]
    public void Import_builds_categories_people_scores_and_walkover()
    {
        var book = SampleBook();
        var category = Assert.Single(book.Categories);
        Assert.Equal("groups", category.Format);
        Assert.Equal(4, category.Players.Count);
        Assert.Equal("J. Côsta", category.Players.First(item => item.Name.Contains("sta")).Name);
        Assert.Contains(category.Games, game => game.Walkover && game.Score == "W.O." && game.Winner == "A. MORTARI");
        Assert.Contains(category.Games, game => game.Score == "6-4 3-6 [10-8]");
        Assert.Equal(new DateOnly(2026, 10, 19), category.Games[0].Date);
        Assert.Equal(0, category.Players.First(item => item.Name == "W. AITA").Group);
    }

    [Fact]
    public void Export_then_import_keeps_the_same_counts()
    {
        var book = SampleBook();
        var exported = StageSheets.Export(book);
        var bytes = MatchExchange.ToWorkbook(exported.Select(sheet => (sheet.Name, sheet.Rows)).ToList());
        var again = StageSheets.Parse(MatchExchange.ReadWorkbook(bytes).Select(sheet => new StageSheets.Sheet(sheet.Name, sheet.Rows)).ToList(), ["J. Côsta"]);
        Assert.Equal(book.Categories.Count, again.Categories.Count);
        Assert.Equal(book.Categories.Sum(item => item.Players.Count), again.Categories.Sum(item => item.Players.Count));
        Assert.Equal(book.Categories.Sum(item => item.Games.Count), again.Categories.Sum(item => item.Games.Count));
        Assert.Equal(book.Categories.Sum(item => item.Games.Count(game => game.Walkover)), again.Categories.Sum(item => item.Games.Count(game => game.Walkover)));
    }

    [Fact]
    public void Finished_groups_fill_the_cross_knockout()
    {
        var category = new TournamentCategory { Name = "50A", Format = "groups", GroupCount = 2, QualifyCount = 2 };
        var players = new List<TournamentParticipant>
        {
            new() { Id = Guid.NewGuid(), CategoryId = category.Id, Name = "1A", Seed = 0, GroupIndex = 0 },
            new() { Id = Guid.NewGuid(), CategoryId = category.Id, Name = "2A", Seed = 1, GroupIndex = 0 },
            new() { Id = Guid.NewGuid(), CategoryId = category.Id, Name = "1B", Seed = 2, GroupIndex = 1 },
            new() { Id = Guid.NewGuid(), CategoryId = category.Id, Name = "2B", Seed = 3, GroupIndex = 1 }
        };
        var matches = new List<TournamentMatch>
        {
            Group(category, players[0], players[1], players[0]),
            Group(category, players[2], players[3], players[2])
        };
        foreach (var slot in StageLogic.Knockout(2, 2))
        {
            matches.Add(new TournamentMatch { CategoryId = category.Id, Round = 100 + slot.Round, Slot = slot.Slot, RoundLabel = slot.Label, Phase = "knockout" });
        }

        StageSheets.SyncKnockout(category, players, matches);
        var semis = matches.Where(item => item.Phase == "knockout" && item.Round == 100).OrderBy(item => item.Slot).ToList();
        Assert.Equal(players[0].Id, semis[0].ParticipantAId);
        Assert.Equal(players[3].Id, semis[0].ParticipantBId);
        Assert.Equal(players[2].Id, semis[1].ParticipantAId);
        Assert.Equal(players[1].Id, semis[1].ParticipantBId);

        semis[0].Score = "6-4";
        semis[0].WinnerParticipantId = players[0].Id;
        StageSheets.SyncKnockout(category, players, matches);
        Assert.Equal(players[0].Id, semis[0].ParticipantAId);
    }

    private static StageSheets.Book SampleBook()
    {
        var schedule = new[]
        {
            new[] { "CATEGORIA", "GRUPO", "JOGO", "HORÁRIO", "JOGADOR1", "JOGADOR2", "PLACAR", "VENCEDOR", "OBS" },
            new[] { "50A", "A", "JG1", "16:00", "W. AITA", "J. COSTA", "6x4 3x6 10x8", "W. AITA", "" },
            new[] { "50A", "A", "JG2", "18:00", "A. MORTARI", "R. PENNA", "1x0", "A. MORTARI", "desist R. PENNA" },
            new[] { "50A", "FINAL", "JG3", "20:00", "W. AITA", "A. MORTARI", "", "", "" }
        };
        var groups = new[]
        {
            new[] { "50A" },
            new[] { "Grupo A" },
            new[] { "Player" },
            new[] { "W. AITA" },
            new[] { "J. COSTA" },
            new[] { "Grupo B" },
            new[] { "A. MORTARI" },
            new[] { "R. PENNA" }
        };
        var bytes = MatchExchange.ToWorkbook([("SEG 1910", schedule), ("Grupos", groups), ("Chaves", [["OITAVAS"], ["JG99 vago"]])]);
        return StageSheets.Parse(
            MatchExchange.ReadWorkbook(bytes).Select(sheet => new StageSheets.Sheet(sheet.Name, sheet.Rows)).ToList(),
            ["J. Côsta"],
            2026);
    }

    private static TournamentMatch Group(TournamentCategory category, TournamentParticipant a, TournamentParticipant b, TournamentParticipant winner) =>
        new()
        {
            CategoryId = category.Id,
            Round = 0,
            Phase = "group",
            ParticipantAId = a.Id,
            ParticipantBId = b.Id,
            WinnerParticipantId = winner.Id,
            Score = "6-4 6-3"
        };
}
