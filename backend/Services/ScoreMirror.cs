using System.Text.RegularExpressions;

namespace ScoreHistory.Api.Services;

public static partial class ScoreMirror
{
    public static string Invert(string score)
    {
        return SetPattern().Replace(score, match =>
        {
            if (match.Groups[1].Success)
            {
                return $"[{match.Groups[2].Value}-{match.Groups[1].Value}]";
            }

            var swapped = $"{match.Groups[4].Value}-{match.Groups[3].Value}";
            if (match.Groups[5].Success && match.Groups[6].Success)
            {
                return $"{swapped}({match.Groups[6].Value}-{match.Groups[5].Value})";
            }

            if (match.Groups[5].Success)
            {
                return $"{swapped}({match.Groups[5].Value})";
            }

            return swapped;
        });
    }

    public static bool? InvertWon(bool? won) => won is null ? null : !won.Value;

    [GeneratedRegex(@"\[(\d+)\s*-\s*(\d+)\]|(\d+)\s*-\s*(\d+)(?:\((\d+)(?:\s*-\s*(\d+))?\))?")]
    private static partial Regex SetPattern();
}
