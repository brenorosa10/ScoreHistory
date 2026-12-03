namespace ScoreHistory.Api.Services;

public static class StageLogic
{
    public sealed record GroupMatch(int Group, int Round, int Slot, int A, int B);

    public sealed record KnockoutSlot(int Round, int Slot, string Label, string? Home, string? Away);

    public static int[] SnakeGroups(int players, int groups)
    {
        groups = Math.Max(1, groups);
        var result = new int[players];
        var index = 0;
        var forward = true;
        while (index < players)
        {
            var order = forward ? Enumerable.Range(0, groups) : Enumerable.Range(0, groups).Reverse();
            foreach (var group in order)
            {
                if (index >= players)
                {
                    break;
                }

                result[index++] = group;
            }

            forward = !forward;
        }

        return result;
    }

    public static IReadOnlyList<GroupMatch> GroupFixtures(IReadOnlyList<int> seedsByGroup)
    {
        var matches = new List<GroupMatch>();
        foreach (var group in seedsByGroup.Distinct().OrderBy(item => item))
        {
            var members = seedsByGroup.Select((value, seed) => (value, seed)).Where(item => item.value == group).Select(item => item.seed).ToList();
            var robin = TournamentLogic.RoundRobin(members.Count);
            foreach (var fixture in robin)
            {
                if (fixture.SeedA is int a && fixture.SeedB is int b)
                {
                    matches.Add(new GroupMatch(group, fixture.Round, fixture.Slot, members[a], members[b]));
                }
            }
        }

        return matches;
    }

    public static IReadOnlyList<KnockoutSlot> Knockout(int groups, int qualify)
    {
        if (groups == 1 && qualify >= 2)
        {
            return [new KnockoutSlot(0, 0, "Final", "1º", "2º")];
        }

        if (qualify <= 1)
        {
            var slots = new List<KnockoutSlot>();
            var roundSize = NextEven(groups);
            for (var slot = 0; slot < roundSize / 2; slot++)
            {
                var home = slot < groups ? $"1{(char)('A' + slot)}" : null;
                var awayIndex = roundSize - 1 - slot;
                var away = awayIndex < groups ? $"1{(char)('A' + awayIndex)}" : null;
                slots.Add(new KnockoutSlot(0, slot, groups <= 2 ? "Final" : TournamentLogic.RoundLabel(roundSize), home, away));
            }

            return slots;
        }

        if (groups == 2)
        {
            return
            [
                new KnockoutSlot(0, 0, "Semifinal", "1A", "2B"),
                new KnockoutSlot(0, 1, "Semifinal", "1B", "2A"),
                new KnockoutSlot(1, 0, "Final", null, null)
            ];
        }

        var first = new List<KnockoutSlot>();
        for (var group = 0; group < groups; group += 2)
        {
            var letter = (char)('A' + group);
            var other = (char)('A' + group + 1);
            first.Add(new KnockoutSlot(0, first.Count, "Quartas", $"1{letter}", $"2{other}"));
            if (group + 1 < groups)
            {
                first.Add(new KnockoutSlot(0, first.Count, "Quartas", $"1{other}", $"2{letter}"));
            }
        }

        first.Add(new KnockoutSlot(1, 0, "Final", null, null));
        return first;
    }

    public static IReadOnlyList<(int Match, string? Court, int Slot)> Suggest(
        int matchCount,
        int courts,
        int slotsPerDay,
        IReadOnlyList<HashSet<int>> busyByMatch)
    {
        courts = Math.Max(1, courts);
        var plan = new List<(int Match, string? Court, int Slot)>();
        var used = new Dictionary<int, HashSet<int>>();
        for (var match = 0; match < matchCount; match++)
        {
            var placed = false;
            for (var slot = 0; slot < slotsPerDay * 7 && !placed; slot++)
            {
                used.TryAdd(slot, []);
                for (var court = 0; court < courts; court++)
                {
                    if (used[slot].Contains(court))
                    {
                        continue;
                    }

                    if (busyByMatch.Count > match && busyByMatch[match].Any(other => plan.Any(item => item.Match == other && item.Slot == slot)))
                    {
                        continue;
                    }

                    used[slot].Add(court);
                    plan.Add((match, $"Quadra {court + 1}", slot));
                    placed = true;
                    break;
                }
            }
        }

        return plan;
    }

    public static int Points(string round, IReadOnlyDictionary<string, int> table)
    {
        if (table.TryGetValue(round, out var points))
        {
            return points;
        }

        return round switch
        {
            "Campeão" => 100,
            "Finalista" => 70,
            "Semifinal" => 50,
            "Quartas" => 30,
            "Oitavas" => 15,
            "W.O." => 0,
            _ => 10
        };
    }

    public static bool SuperTiebreakOk(int winner, int loser) =>
        winner >= 10 && winner - loser >= 2 && loser >= 0;

    public static (int Day, int Month)? SheetDate(string name)
    {
        var digits = new string(name.Where(char.IsDigit).ToArray());
        if (digits.Length < 3)
        {
            return null;
        }

        var day = int.Parse(digits[..^2]);
        var month = int.Parse(digits[^2..]);
        if (day is < 1 or > 31 || month is < 1 or > 12)
        {
            return null;
        }

        return (day, month);
    }

    public sealed record ImportedRow(string Category, string Group, string Game, string Time, string Player1, string Player2, string Score, string Winner, string Note);

    public static IReadOnlyList<ImportedRow> ParseSchedule(IReadOnlyList<string[]> rows)
    {
        if (rows.Count == 0)
        {
            return [];
        }

        var header = rows[0].Select(cell => (cell ?? "").Trim().ToLowerInvariant()).ToArray();
        int Col(params string[] names)
        {
            for (var i = 0; i < header.Length; i++)
            {
                if (names.Any(name => header[i].Contains(name)))
                {
                    return i;
                }
            }

            return -1;
        }

        var category = Col("categoria");
        var group = Col("grupo");
        var game = Col("jogo");
        var time = Col("hor");
        var p1 = Col("jogador1", "jogador 1", "player1");
        var p2 = Col("jogador2", "jogador 2", "player2");
        var score = Col("placar");
        var winner = Col("vencedor", "resultado");
        var note = Col("obs", "nota", "desist");
        if (category < 0 || p1 < 0 || p2 < 0)
        {
            return [];
        }

        string Cell(string[] cells, int index) => index >= 0 && index < cells.Length ? cells[index].Trim() : "";
        return rows.Skip(1)
            .Where(cells => cells.Any(cell => !string.IsNullOrWhiteSpace(cell)))
            .Select(cells => new ImportedRow(Cell(cells, category), Cell(cells, group), Cell(cells, game), Cell(cells, time), Cell(cells, p1), Cell(cells, p2), Cell(cells, score), Cell(cells, winner), Cell(cells, note)))
            .Where(row => row.Player1.Length > 0 && row.Player2.Length > 0)
            .ToList();
    }

    private static int NextEven(int value)
    {
        var size = 1;
        while (size < value)
        {
            size *= 2;
        }

        return Math.Max(2, size);
    }
}
