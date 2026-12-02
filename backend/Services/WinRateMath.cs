namespace ScoreHistory.Api.Services;

public static class WinRateMath
{
    public sealed record Sample(DateTime PlayedAt, bool? Won);

    public sealed record Point(string Label, DateTime At, int Played, int Wins, int Losses, int Draws, int WinRate);

    public static int Percent(int wins, int losses)
    {
        var decided = wins + losses;
        return decided <= 0 ? 0 : (int)Math.Round(wins * 100d / decided);
    }

    public static IReadOnlyList<Point> Cumulative(IReadOnlyList<Sample> samples)
    {
        var ordered = samples.OrderBy(sample => sample.PlayedAt).ToList();
        var points = new List<Point>(ordered.Count);
        var played = 0;
        var wins = 0;
        var losses = 0;
        var draws = 0;
        foreach (var sample in ordered)
        {
            played++;
            if (sample.Won == true)
            {
                wins++;
            }
            else if (sample.Won == false)
            {
                losses++;
            }
            else
            {
                draws++;
            }

            points.Add(new Point(
                sample.PlayedAt.ToString("dd/MM"),
                sample.PlayedAt,
                played,
                wins,
                losses,
                draws,
                Percent(wins, losses)));
        }

        if (points.Count <= 24)
        {
            return points;
        }

        var step = (int)Math.Ceiling(points.Count / 24d);
        var sampled = new List<Point>();
        for (var i = step - 1; i < points.Count; i += step)
        {
            sampled.Add(points[i]);
        }

        if (sampled[^1] != points[^1])
        {
            sampled.Add(points[^1]);
        }

        return sampled;
    }

    public static int BestWinStreak(IReadOnlyList<bool?> resultsInOrder)
    {
        var best = 0;
        var current = 0;
        foreach (var won in resultsInOrder)
        {
            if (won == true)
            {
                current++;
                best = Math.Max(best, current);
            }
            else
            {
                current = 0;
            }
        }

        return best;
    }
}
