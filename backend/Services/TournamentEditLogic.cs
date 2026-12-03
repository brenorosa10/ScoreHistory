namespace ScoreHistory.Api.Services;

public static class TournamentEditLogic
{
    public sealed record Fixture(int Round, int Slot, int? A, int? B, int? Winner, bool Bye, bool Played);

    public static bool Started(IEnumerable<Fixture> fixtures) =>
        fixtures.Any(item => item.Played);

    public static int? OpenByeSlot(IReadOnlyList<Fixture> fixtures)
    {
        foreach (var fixture in fixtures.Where(item => item.Round == 0 && item.Bye && !item.Played))
        {
            var next = fixtures.FirstOrDefault(item => item.Round == fixture.Round + 1 && item.Slot == fixture.Slot / 2);
            if (next is null || !next.Played)
            {
                return fixture.Slot;
            }
        }

        return null;
    }

    public static IReadOnlyList<(int Round, int Slot, int A, int B)> RobinNewcomer(int newcomer, IReadOnlyList<int> others, int nextRound)
    {
        return others
            .Where(seed => seed != newcomer)
            .Select((seed, index) => (nextRound, index, seed, newcomer))
            .ToList();
    }

    public static IReadOnlyList<Fixture> Walkovers(IReadOnlyList<Fixture> fixtures, int withdrawn, IReadOnlySet<int> alsoWithdrawn)
    {
        var list = fixtures.Select(item => item).ToList();
        var changed = true;
        while (changed)
        {
            changed = false;
            for (var i = 0; i < list.Count; i++)
            {
                var fixture = list[i];
                if (fixture.Played || fixture.A is null || fixture.B is null)
                {
                    continue;
                }

                var leftOut = fixture.A == withdrawn || alsoWithdrawn.Contains(fixture.A.Value);
                var rightOut = fixture.B == withdrawn || alsoWithdrawn.Contains(fixture.B.Value);
                if (leftOut == rightOut)
                {
                    continue;
                }

                var winner = leftOut ? fixture.B : fixture.A;
                list[i] = fixture with { Winner = winner, Played = true, Bye = false };
                var nextIndex = list.FindIndex(item => item.Round == fixture.Round + 1 && item.Slot == fixture.Slot / 2);
                if (nextIndex >= 0 && !list[nextIndex].Played)
                {
                    var next = list[nextIndex];
                    list[nextIndex] = fixture.Slot % 2 == 0 ? next with { A = winner } : next with { B = winner };
                }

                changed = true;
            }
        }

        return list;
    }
}
