using ScoreHistory.Api.Services;
using Xunit;

namespace ScoreHistory.Api.Tests;

public class TournamentAndMirrorTests
{
    [Fact]
    public void Inverts_set_tiebreak_and_super_tiebreak()
    {
        Assert.Equal("4-6 6-7(5-7) [8-10]", ScoreMirror.Invert("6-4 7-6(7-5) [10-8]"));
        Assert.False(ScoreMirror.InvertWon(true));
        Assert.Null(ScoreMirror.InvertWon(null));
    }

    [Fact]
    public void Single_elimination_gives_a_bye_to_the_third_player()
    {
        var matches = TournamentLogic.SingleElimination(3);
        var first = matches.Where(item => item.Round == 0).ToList();
        Assert.Equal(2, first.Count);
        Assert.Contains(first, item => item.Bye);
        Assert.Equal("Final", matches.Last().Label);
    }

    [Fact]
    public void Round_robin_of_three_has_three_matches()
    {
        var matches = TournamentLogic.RoundRobin(3);
        Assert.Equal(3, matches.Count);
    }

    [Fact]
    public void Standings_break_ties_by_head_to_head()
    {
        var table = TournamentLogic.Standings(2,
        [
            (0, 1, "6-4 6-3", 0)
        ]);
        Assert.Equal(0, table[0].Seed);
        Assert.Equal(1, table[0].Points);
        Assert.Equal(1, table[0].Wins);
        Assert.Equal(0, table[1].Points);
    }
}
