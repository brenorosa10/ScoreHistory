using ScoreHistory.Api.Services;
using Xunit;

namespace ScoreHistory.Api.Tests;

public class TournamentEditTests
{
    [Fact]
    public void Regeneration_grows_the_bracket_when_a_player_is_appended()
    {
        var before = TournamentLogic.SingleElimination(3);
        var after = TournamentLogic.SingleElimination(4);
        Assert.Contains(before, item => item.Bye);
        Assert.DoesNotContain(after.Where(item => item.Round == 0), item => item.Bye);
        Assert.Equal(2, after.Count(item => item.Round == 0));
    }

    [Fact]
    public void Open_bye_is_the_unplayed_first_round_slot()
    {
        var fixtures = new List<TournamentEditLogic.Fixture>
        {
            new(0, 0, 0, 1, null, false, false),
            new(0, 1, 2, null, 2, true, false),
            new(1, 0, null, null, null, false, false)
        };
        Assert.Equal(1, TournamentEditLogic.OpenByeSlot(fixtures));
        fixtures[2] = fixtures[2] with { Played = true };
        Assert.Null(TournamentEditLogic.OpenByeSlot(fixtures));
    }

    [Fact]
    public void Walkover_advances_the_opponent_and_stops_at_a_played_match()
    {
        var fixtures = new List<TournamentEditLogic.Fixture>
        {
            new(0, 0, 0, 1, null, false, false),
            new(0, 1, 2, 3, 2, false, true),
            new(1, 0, null, 2, null, false, false)
        };
        var next = TournamentEditLogic.Walkovers(fixtures, withdrawn: 1, alsoWithdrawn: new HashSet<int>());
        Assert.Equal(0, next[0].Winner);
        Assert.True(next[0].Played);
        Assert.Equal(0, next[2].A);
        Assert.Equal(2, next[2].B);
    }

    [Fact]
    public void Round_robin_newcomer_plays_everyone_else()
    {
        var pairs = TournamentEditLogic.RobinNewcomer(3, [0, 1, 2], 4);
        Assert.Equal(3, pairs.Count);
        Assert.Contains(pairs, item => item.A == 0 && item.B == 3);
        Assert.Contains(pairs, item => item.A == 2 && item.B == 3);
    }
}
