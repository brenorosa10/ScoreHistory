using System.Text.RegularExpressions;

namespace ScoreHistory.Api.Services;

public static partial class ScoreSets
{
    public sealed record SetLine(string Label, int Mine, int Theirs, int? TiebreakMine, int? TiebreakTheirs);

    public static IReadOnlyList<SetLine> Parse(string? score)
    {
        if (string.IsNullOrWhiteSpace(score))
        {
            return [];
        }

        var lines = new List<SetLine>();
        var index = 1;
        foreach (Match match in SetPattern().Matches(score))
        {
            if (match.Groups[1].Success)
            {
                lines.Add(new SetLine(
                    "Tie-break",
                    int.Parse(match.Groups[1].Value),
                    int.Parse(match.Groups[2].Value),
                    null,
                    null));
                continue;
            }

            var mine = int.Parse(match.Groups[3].Value);
            var theirs = int.Parse(match.Groups[4].Value);
            int? tbMine = null;
            int? tbTheirs = null;
            if (match.Groups[5].Success && match.Groups[6].Success)
            {
                tbMine = int.Parse(match.Groups[5].Value);
                tbTheirs = int.Parse(match.Groups[6].Value);
            }
            else if (match.Groups[5].Success)
            {
                var loser = int.Parse(match.Groups[5].Value);
                var winner = loser <= 5 ? 7 : loser + 2;
                if (mine > theirs)
                {
                    tbMine = winner;
                    tbTheirs = loser;
                }
                else if (theirs > mine)
                {
                    tbMine = loser;
                    tbTheirs = winner;
                }
            }

            lines.Add(new SetLine($"Set {index}", mine, theirs, tbMine, tbTheirs));
            index++;
        }

        return lines;
    }

    [GeneratedRegex(
        @"\[(\d+)\s*-\s*(\d+)\]|(\d+)\s*-\s*(\d+)(?:\((\d+)(?:\s*-\s*(\d+))?\))?",
        RegexOptions.CultureInvariant)]
    private static partial Regex SetPattern();
}
