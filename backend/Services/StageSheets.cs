using System.Globalization;
using System.Text;
using ScoreHistory.Api.Models;

namespace ScoreHistory.Api.Services;

public static class StageSheets
{
    public sealed record Sheet(string Name, IReadOnlyList<string[]> Rows);

    public sealed record Player(string Name, int? Group);

    public sealed record Game(
        string Category,
        string Group,
        string GameNumber,
        string Time,
        string Player1,
        string Player2,
        string Score,
        string Winner,
        string Note,
        DateOnly? Date,
        bool Walkover,
        string Phase);

    public sealed record CategoryPlan(string Name, string Format, int GroupCount, int QualifyCount, IReadOnlyList<Player> Players, IReadOnlyList<Game> Games);

    public sealed record Book(string Name, IReadOnlyList<CategoryPlan> Categories, IReadOnlyList<string> Warnings);

    public static string Fold(string value)
    {
        var form = value.Trim().Normalize(NormalizationForm.FormD);
        var chars = form.Where(character => CharUnicodeInfo.GetUnicodeCategory(character) != UnicodeCategory.NonSpacingMark);
        return new string(chars.ToArray()).Normalize(NormalizationForm.FormC).ToLowerInvariant();
    }

    public static Book Parse(IReadOnlyList<Sheet> sheets, IReadOnlyList<string>? knownPeople = null, int? year = null)
    {
        var warnings = new List<string>();
        var groups = new Dictionary<string, Dictionary<string, int>>(StringComparer.OrdinalIgnoreCase);
        var games = new List<Game>();
        var title = "Etapa";
        foreach (var sheet in sheets)
        {
            if (IsNamed(sheet.Name, "grupos"))
            {
                ReadGroups(sheet.Rows, groups, warnings);
            }
            else if (IsNamed(sheet.Name, "chaves"))
            {
                warnings.Add("A aba Chaves entra como resumo. Os jogos da programação prevalecem quando o número JG coincide.");
            }
            else if (IsNamed(sheet.Name, "qc"))
            {
                continue;
            }
            else
            {
                var date = StageLogic.SheetDate(sheet.Name);
                var when = date is null ? (DateOnly?)null : new DateOnly(year ?? DateTime.UtcNow.Year, date.Value.Month, date.Value.Day);
                foreach (var row in StageLogic.ParseSchedule(sheet.Rows))
                {
                    games.Add(ToGame(row, when));
                }
            }
        }

        ApplyBrackets(sheets.FirstOrDefault(sheet => IsNamed(sheet.Name, "chaves")), games, warnings);
        var known = (knownPeople ?? []).GroupBy(Fold).ToDictionary(item => item.Key, item => item.First());
        var plans = new List<CategoryPlan>();
        foreach (var name in games.Select(game => game.Category).Where(item => item.Length > 0).Distinct(StringComparer.OrdinalIgnoreCase))
        {
            var categoryGames = games.Where(game => string.Equals(game.Category, name, StringComparison.OrdinalIgnoreCase)).ToList();
            var membership = groups.FirstOrDefault(item => string.Equals(item.Key, name, StringComparison.OrdinalIgnoreCase)).Value;
            var players = new Dictionary<string, Player>(StringComparer.Ordinal);
            void Add(string raw, int? group)
            {
                if (string.IsNullOrWhiteSpace(raw))
                {
                    return;
                }

                var display = known.TryGetValue(Fold(raw), out var canonical) ? canonical : raw.Trim();
                var key = Fold(display);
                if (!players.TryGetValue(key, out var player))
                {
                    players[key] = new Player(display, group);
                }
                else if (player.Group is null && group is not null)
                {
                    players[key] = player with { Group = group };
                }
            }

            if (membership is not null)
            {
                foreach (var item in membership)
                {
                    Add(item.Key, item.Value);
                }
            }

            foreach (var game in categoryGames)
            {
                Add(game.Player1, GroupIndex(game.Group));
                Add(game.Player2, GroupIndex(game.Group));
            }

            var letters = players.Values.Select(item => item.Group).Where(item => item is not null).Distinct().Count();
            var hasKnockout = categoryGames.Any(game => game.Phase == "knockout");
            var hasGroup = letters > 0 || categoryGames.Any(game => game.Phase == "group");
            var format = hasGroup && hasKnockout ? "groups" : hasKnockout ? "single" : hasGroup && letters > 1 ? "groups" : "robin";

            plans.Add(new CategoryPlan(name, format, Math.Max(1, letters), letters > 1 ? 2 : 1, players.Values.ToList(), categoryGames));
        }

        if (plans.Count == 0)
        {
            warnings.Add("Não encontrei jogos. Use as colunas categoria, jogador1 e jogador2.");
        }

        return new Book(title, plans, warnings);
    }

    public static IReadOnlyList<Sheet> Export(Book book)
    {
        var sheets = new List<Sheet>();
        foreach (var day in book.Categories.SelectMany(item => item.Games).GroupBy(game => game.Date).OrderBy(group => group.Key ?? DateOnly.MaxValue))
        {
            var rows = new List<string[]>
            {
                new[] { "CATEGORIA", "GRUPO", "JOGO", "HORÁRIO", "JOGADOR1", "JOGADOR2", "PLACAR", "VENCEDOR", "OBS" }
            };
            foreach (var game in day.OrderBy(item => item.Time).ThenBy(item => item.GameNumber))
            {
                rows.Add(new[] { game.Category, game.Group, game.GameNumber, game.Time, game.Player1, game.Player2, game.Score, game.Winner, game.Note });
            }

            var name = day.Key is DateOnly date ? $"DIA {date:ddMM}" : "SEM DATA";
            sheets.Add(new Sheet(name, rows));
        }

        var groupRows = new List<string[]> { new[] { "CATEGORIA", "GRUPO", "JOGADOR", "V", "S" } };
        var chaveRows = new List<string[]> { new[] { "CATEGORIA", "FASE", "JOGO", "JOGADOR1", "JOGADOR2", "PLACAR", "VENCEDOR" } };
        var qcRows = new List<string[]> { new[] { "CATEGORIA", "CAMPEÃO", "FINALISTA" } };
        foreach (var category in book.Categories)
        {
            foreach (var player in category.Players)
            {
                var played = category.Games.Where(game => game.Phase == "group" && (Fold(game.Player1) == Fold(player.Name) || Fold(game.Player2) == Fold(player.Name))).ToList();
                var wins = played.Count(game => Fold(game.Winner) == Fold(player.Name));
                var balance = played.Sum(game => SetBalance(game, player.Name));
                groupRows.Add(new[] { category.Name, player.Group is int index ? ((char)('A' + index)).ToString() : "Único", player.Name, wins.ToString(CultureInfo.InvariantCulture), balance.ToString(CultureInfo.InvariantCulture) });
            }

            foreach (var game in category.Games.Where(game => game.Phase == "knockout"))
            {
                chaveRows.Add(new[] { category.Name, game.Group, game.GameNumber, game.Player1, game.Player2, game.Score, game.Winner });
            }

            var final = category.Games.LastOrDefault(game => game.Group.Contains("FINAL", StringComparison.OrdinalIgnoreCase) && !game.Group.Contains("SEMI", StringComparison.OrdinalIgnoreCase));
            var champion = final is null ? "" : final.Winner;
            var finalist = final is null ? "" : Fold(final.Winner) == Fold(final.Player1) ? final.Player2 : final.Player1;
            qcRows.Add(new[] { category.Name, champion, finalist });
        }

        sheets.Add(new Sheet("Grupos", groupRows));
        sheets.Add(new Sheet("Chaves", chaveRows));
        sheets.Add(new Sheet("QC", qcRows));
        return sheets;
    }

    public static void SyncKnockout(TournamentCategory category, IReadOnlyList<TournamentParticipant> people, IList<TournamentMatch> matches)
    {
        if (category.Format != "groups")
        {
            return;
        }

        var knockout = matches.Where(item => item.CategoryId == category.Id && item.Phase == "knockout").ToList();
        if (knockout.Count == 0 || knockout.Any(item => item.Score is not null))
        {
            return;
        }

        var groupMatches = matches.Where(item => item.CategoryId == category.Id && item.Phase == "group" && !item.Voided).ToList();
        var ready = groupMatches.Count > 0 && groupMatches.All(item => item.WinnerParticipantId is not null);
        var ranking = new Dictionary<Guid, (int Group, int Place)>();
        if (ready)
        {
            foreach (var group in people.Where(item => item.CategoryId == category.Id && item.GroupIndex is not null).GroupBy(item => item.GroupIndex!.Value))
            {
                var members = group.OrderBy(item => item.Seed).ToList();
                var index = members.Select((item, position) => (item.Id, position)).ToDictionary(item => item.Id, item => item.position);
                var played = new List<(int A, int B, string Score, int Winner)>();
                foreach (var match in groupMatches)
                {
                    if (match.ParticipantAId is not Guid a || match.ParticipantBId is not Guid b || match.WinnerParticipantId is not Guid winner)
                    {
                        continue;
                    }

                    if (!index.ContainsKey(a) || !index.ContainsKey(b) || !index.ContainsKey(winner))
                    {
                        continue;
                    }

                    played.Add((index[a], index[b], match.Score ?? "0-0", index[winner]));
                }

                var table = TournamentLogic.Standings(members.Count, played);
                for (var place = 0; place < table.Count; place++)
                {
                    ranking[members[table[place].Seed].Id] = (group.Key, place + 1);
                }
            }
        }

        foreach (var slot in StageLogic.Knockout(Math.Max(1, category.GroupCount), Math.Max(1, category.QualifyCount)))
        {
            var match = knockout.FirstOrDefault(item => item.Round == 100 + slot.Round && item.Slot == slot.Slot);
            if (match is null || match.Score is not null)
            {
                continue;
            }

            match.ParticipantAId = ready ? Resolve(slot.Home, ranking) : null;
            match.ParticipantBId = ready ? Resolve(slot.Away, ranking) : null;
            match.WinnerParticipantId = null;
            match.Bye = false;
        }
    }

    public static string RoundReached(string? lostLabel, bool champion, bool gaveWalkover)
    {
        if (gaveWalkover)
        {
            return "W.O.";
        }

        if (champion)
        {
            return "Campeão";
        }

        var label = lostLabel ?? "";
        if (label.Contains("FINAL", StringComparison.OrdinalIgnoreCase) && !label.Contains("SEMI", StringComparison.OrdinalIgnoreCase))
        {
            return "Finalista";
        }

        if (label.Contains("SEMI", StringComparison.OrdinalIgnoreCase))
        {
            return "Semifinal";
        }

        if (label.Contains("QUARTA", StringComparison.OrdinalIgnoreCase))
        {
            return "Quartas";
        }

        if (label.Contains("OITAVA", StringComparison.OrdinalIgnoreCase) || label.Contains("R16", StringComparison.OrdinalIgnoreCase))
        {
            return "Oitavas";
        }

        return "Grupo";
    }

    private static Guid? Resolve(string? code, Dictionary<Guid, (int Group, int Place)> ranking)
    {
        if (string.IsNullOrWhiteSpace(code))
        {
            return null;
        }

        if (code is "1º" or "1o")
        {
            return ranking.FirstOrDefault(item => item.Value.Place == 1).Key is Guid id && id != Guid.Empty ? id : null;
        }

        if (code is "2º" or "2o")
        {
            return ranking.FirstOrDefault(item => item.Value.Place == 2).Key is Guid id && id != Guid.Empty ? id : null;
        }

        if (code.Length < 2 || !char.IsDigit(code[0]))
        {
            return null;
        }

        var place = code[0] - '0';
        var group = char.ToUpperInvariant(code[1]) - 'A';
        var found = ranking.FirstOrDefault(item => item.Value.Group == group && item.Value.Place == place);
        return found.Key == Guid.Empty ? null : found.Key;
    }

    private static Game ToGame(StageLogic.ImportedRow row, DateOnly? date)
    {
        var note = row.Note ?? "";
        var walkover = note.Contains("desist", StringComparison.OrdinalIgnoreCase);
        var score = walkover ? "W.O." : NormalizeScore(row.Score);
        var winner = row.Winner;
        if (walkover)
        {
            var marker = note.Split(' ', 2, StringSplitOptions.RemoveEmptyEntries);
            var quit = marker.Length == 2 ? marker[1] : "";
            if (Fold(quit) == Fold(row.Player1))
            {
                winner = row.Player2;
            }
            else if (Fold(quit) == Fold(row.Player2) || string.IsNullOrWhiteSpace(winner))
            {
                winner = Fold(quit) == Fold(row.Player1) ? row.Player2 : row.Player1;
            }
        }

        var phase = PhaseOf(row.Group);
        return new Game(row.Category, row.Group, row.Game, row.Time, row.Player1, row.Player2, score, winner, note, date, walkover, phase);
    }

    private static string NormalizeScore(string score)
    {
        var parts = score.Split([' ', ','], StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries);
        var sets = new List<string>();
        for (var i = 0; i < parts.Length; i++)
        {
            var token = parts[i].Replace('x', '-').Replace('X', '-');
            var bits = token.Split('-', StringSplitOptions.RemoveEmptyEntries);
            if (bits.Length == 2 && int.TryParse(bits[0], out var home) && int.TryParse(bits[1], out var away) && i >= 2 && Math.Max(home, away) >= 10)
            {
                sets.Add($"[{home}-{away}]");
            }
            else
            {
                sets.Add(token);
            }
        }

        return string.Join(' ', sets);
    }

    private static string PhaseOf(string group)
    {
        var value = group.Trim();
        if (value.Contains("OITAVA", StringComparison.OrdinalIgnoreCase)
            || value.Contains("QUARTA", StringComparison.OrdinalIgnoreCase)
            || value.Contains("SEMI", StringComparison.OrdinalIgnoreCase)
            || value.Contains("FINAL", StringComparison.OrdinalIgnoreCase)
            || value.Contains("R16", StringComparison.OrdinalIgnoreCase))
        {
            return "knockout";
        }

        return "group";
    }

    private static int? GroupIndex(string group)
    {
        var value = group.Trim();
        if (value.Length == 1 && value[0] is >= 'A' and <= 'H')
        {
            return value[0] - 'A';
        }

        if (value.StartsWith("GRUPO ", StringComparison.OrdinalIgnoreCase) && value.Length >= 7)
        {
            var letter = char.ToUpperInvariant(value[^1]);
            if (letter is >= 'A' and <= 'H')
            {
                return letter - 'A';
            }
        }

        return null;
    }

    private static void ReadGroups(IReadOnlyList<string[]> rows, Dictionary<string, Dictionary<string, int>> groups, List<string> warnings)
    {
        string? category = null;
        int? group = null;
        var named = 0;
        foreach (var row in rows)
        {
            var cells = row.Select(cell => (cell ?? "").Trim()).Where(cell => cell.Length > 0).ToArray();
            if (cells.Length == 0)
            {
                continue;
            }

            var head = cells[0];
            if (head.Contains("grupo", StringComparison.OrdinalIgnoreCase))
            {
                group = head.Contains("único", StringComparison.OrdinalIgnoreCase) || head.Contains("unico", StringComparison.OrdinalIgnoreCase) ? 0 : GroupIndex(head.Replace("Grupo", "", StringComparison.OrdinalIgnoreCase).Trim()) ?? group;
                continue;
            }

            if (head.Equals("player", StringComparison.OrdinalIgnoreCase) || head.Equals("jogador", StringComparison.OrdinalIgnoreCase) || head.Equals("nome", StringComparison.OrdinalIgnoreCase))
            {
                continue;
            }

            if (cells.Length == 1 && !head.Contains(' ') && category is null)
            {
                category = head;
                continue;
            }

            if (cells.Length == 1 && group is null)
            {
                category = head;
                group = null;
                continue;
            }

            if (category is null)
            {
                warnings.Add($"Linha de grupo sem categoria: {head}.");
                continue;
            }

            groups.TryAdd(category, new Dictionary<string, int>(StringComparer.OrdinalIgnoreCase));
            if (group is int index)
            {
                groups[category][head] = index;
                named++;
            }
        }

        if (named == 0)
        {
            warnings.Add("A aba Grupos não trouxe jogadores reconhecíveis.");
        }
    }

    private static void ApplyBrackets(Sheet? sheet, List<Game> games, List<string> warnings)
    {
        if (sheet is null || sheet.Rows.Count == 0)
        {
            return;
        }

        var header = sheet.Rows[0];
        var attached = 0;
        for (var r = 1; r < sheet.Rows.Count; r++)
        {
            var row = sheet.Rows[r];
            for (var c = 0; c < row.Length && c < header.Length; c++)
            {
                var text = row[c] ?? "";
                var number = System.Text.RegularExpressions.Regex.Match(text, @"JG\s*(\d+)", System.Text.RegularExpressions.RegexOptions.IgnoreCase);
                if (!number.Success)
                {
                    continue;
                }

                var game = games.FirstOrDefault(item => Digits(item.GameNumber) == number.Groups[1].Value);
                if (game is null)
                {
                    warnings.Add($"Chave {header[c]} cita {number.Value}, que não está na programação.");
                    continue;
                }

                var index = games.IndexOf(game);
                games[index] = game with { Group = header[c], Phase = "knockout" };
                attached++;
            }
        }

        if (attached == 0 && sheet.Rows.Count > 1)
        {
            warnings.Add("Não consegui ligar a aba Chaves aos jogos numerados.");
        }
    }

    private static string Digits(string value)
    {
        var digits = new string(value.Where(char.IsDigit).ToArray());
        return digits.TrimStart('0').Length == 0 ? digits : digits.TrimStart('0');
    }

    private static int SetBalance(Game game, string player)
    {
        var sets = ScoreSets.Parse(game.Score.Replace('x', '-').Replace('X', '-'));
        var mine = Fold(game.Player1) == Fold(player);
        var forPlayer = sets.Count(set => mine ? set.Mine > set.Theirs : set.Theirs > set.Mine);
        var against = sets.Count(set => mine ? set.Theirs > set.Mine : set.Mine > set.Theirs);
        return forPlayer - against;
    }

    private static bool IsNamed(string name, string expected) =>
        Fold(name).StartsWith(expected, StringComparison.Ordinal);
}
