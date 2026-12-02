using System.Text.RegularExpressions;

namespace ScoreHistory.Api.Services;

public static partial class ScoreSets
{
    public sealed record SetLine(string Label, int Mine, int Theirs);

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
            var mine = int.Parse(match.Groups[1].Success ? match.Groups[1].Value : match.Groups[3].Value);
            var theirs = int.Parse(match.Groups[2].Success ? match.Groups[2].Value : match.Groups[4].Value);
            var tiebreak = match.Groups[1].Success;
            lines.Add(new SetLine(tiebreak ? "Tie-break" : $"Set {index}", mine, theirs));
            if (!tiebreak)
            {
                index++;
            }
        }

        return lines;
    }

    [GeneratedRegex(@"\[(\d+)\s*-\s*(\d+)\]|(\d+)\s*-\s*(\d+)")]
    private static partial Regex SetPattern();
}
