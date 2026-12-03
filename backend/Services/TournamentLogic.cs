namespace ScoreHistory.Api.Services;

public static class TournamentLogic
{
    public sealed record GeneratedMatch(int Round, int Slot, string Label, int? SeedA, int? SeedB, bool Bye);

    public sealed record Standing(
        int Seed,
        int Played,
        int Wins,
        int Losses,
        int SetsFor,
        int SetsAgainst,
        int GamesFor,
        int GamesAgainst,
        int Points);

    public static int NextPowerOfTwo(int count)
    {
        var size = 1;
        while (size < count)
        {
            size *= 2;
        }

        return Math.Max(size, 2);
    }

    public static string RoundLabel(int playersInRound)
    {
        return playersInRound switch
        {
            <= 2 => "Final",
            <= 4 => "Semifinal",
            <= 8 => "Quartas",
            <= 16 => "Oitavas",
            _ => $"Rodada de {playersInRound}"
        };
    }

    public static IReadOnlyList<GeneratedMatch> SingleElimination(int participantCount)
    {
        var size = NextPowerOfTwo(Math.Max(participantCount, 2));
        var matches = new List<GeneratedMatch>();
        var round = 0;
        var remaining = size;
        while (remaining >= 2)
        {
            var slots = remaining / 2;
            for (var slot = 0; slot < slots; slot++)
            {
                int? seedA = null;
                int? seedB = null;
                var bye = false;
                if (round == 0)
                {
                    seedA = slot;
                    var opposite = size - 1 - slot;
                    seedB = opposite < participantCount ? opposite : null;
                    bye = seedB is null;
                }

                matches.Add(new GeneratedMatch(round, slot, RoundLabel(remaining), seedA, seedB, bye));
            }

            remaining /= 2;
            round++;
        }

        return matches;
    }

    public static IReadOnlyList<GeneratedMatch> RoundRobin(int participantCount)
    {
        var indexes = Enumerable.Range(0, participantCount).ToList();
        if (indexes.Count % 2 == 1)
        {
            indexes.Add(-1);
        }

        var rounds = indexes.Count - 1;
        var half = indexes.Count / 2;
        var matches = new List<GeneratedMatch>();
        var rotation = indexes.ToList();
        for (var round = 0; round < rounds; round++)
        {
            var slot = 0;
            for (var i = 0; i < half; i++)
            {
                var a = rotation[i];
                var b = rotation[rotation.Count - 1 - i];
                if (a >= 0 && b >= 0)
                {
                    matches.Add(new GeneratedMatch(round, slot, $"Rodada {round + 1}", a, b, false));
                    slot++;
                }
            }

            var last = rotation[^1];
            rotation.RemoveAt(rotation.Count - 1);
            rotation.Insert(1, last);
        }

        return matches;
    }

    public static IReadOnlyList<Standing> Standings(
        int participantCount,
        IReadOnlyList<(int A, int B, string Score, int Winner)> played)
    {
        var rows = Enumerable.Range(0, participantCount)
            .Select(seed => new Mutable(seed))
            .ToArray();
        foreach (var match in played)
        {
            var sets = ScoreSets.Parse(match.Score);
            var setsForA = sets.Count(set => set.Mine > set.Theirs);
            var setsForB = sets.Count(set => set.Theirs > set.Mine);
            var gamesA = sets.Sum(set => set.Mine);
            var gamesB = sets.Sum(set => set.Theirs);
            var a = rows[match.A];
            var b = rows[match.B];
            a.Played++;
            b.Played++;
            a.SetsFor += setsForA;
            a.SetsAgainst += setsForB;
            b.SetsFor += setsForB;
            b.SetsAgainst += setsForA;
            a.GamesFor += gamesA;
            a.GamesAgainst += gamesB;
            b.GamesFor += gamesB;
            b.GamesAgainst += gamesA;
            if (match.Winner == match.A)
            {
                a.Wins++;
                a.Points++;
                b.Losses++;
            }
            else
            {
                b.Wins++;
                b.Points++;
                a.Losses++;
            }

            a.Results[match.B] = match.Winner == match.A;
            b.Results[match.A] = match.Winner == match.B;
        }

        return rows
            .OrderByDescending(row => row.Points)
            .ThenByDescending(row => HeadToHead(row, rows))
            .ThenByDescending(row => row.SetsFor - row.SetsAgainst)
            .ThenByDescending(row => row.GamesFor - row.GamesAgainst)
            .ThenBy(row => row.Seed)
            .Select(row => new Standing(row.Seed, row.Played, row.Wins, row.Losses, row.SetsFor, row.SetsAgainst, row.GamesFor, row.GamesAgainst, row.Points))
            .ToList();
    }

    private static int HeadToHead(Mutable row, Mutable[] rows)
    {
        var tied = rows.Where(other => other.Seed != row.Seed && other.Points == row.Points).ToArray();
        if (tied.Length == 0)
        {
            return 0;
        }

        var wins = 0;
        foreach (var other in tied)
        {
            if (row.Results.TryGetValue(other.Seed, out var won) && won)
            {
                wins++;
            }
        }

        return wins;
    }

    private sealed class Mutable(int seed)
    {
        public int Seed { get; } = seed;
        public int Played { get; set; }
        public int Wins { get; set; }
        public int Losses { get; set; }
        public int SetsFor { get; set; }
        public int SetsAgainst { get; set; }
        public int GamesFor { get; set; }
        public int GamesAgainst { get; set; }
        public int Points { get; set; }
        public Dictionary<int, bool> Results { get; } = [];
    }
}
