namespace ScoreHistory.Api.Services;

public static class Surfaces
{
    public const string Clay = "Saibro";
    public const string Hard = "Rápida";
    public const string Grass = "Grama";
    public const string Sand = "Areia";

    public static readonly string[] All = [Clay, Hard, Grass, Sand];

    public static string? Normalize(string? value)
    {
        if (string.IsNullOrWhiteSpace(value))
        {
            return null;
        }

        var trimmed = value.Trim();
        foreach (var surface in All)
        {
            if (string.Equals(surface, trimmed, StringComparison.OrdinalIgnoreCase))
            {
                return surface;
            }
        }

        if (trimmed.Equals("rapida", StringComparison.OrdinalIgnoreCase)
            || trimmed.Equals("dura", StringComparison.OrdinalIgnoreCase)
            || trimmed.Equals("hard", StringComparison.OrdinalIgnoreCase))
        {
            return Hard;
        }

        if (trimmed.Equals("clay", StringComparison.OrdinalIgnoreCase))
        {
            return Clay;
        }

        if (trimmed.Equals("grass", StringComparison.OrdinalIgnoreCase))
        {
            return Grass;
        }

        if (trimmed.Equals("sand", StringComparison.OrdinalIgnoreCase)
            || trimmed.Equals("praia", StringComparison.OrdinalIgnoreCase))
        {
            return Sand;
        }

        return trimmed.Length > 32 ? trimmed[..32] : trimmed;
    }

    public static string? Effective(string? surface, string? courtType)
    {
        var explicitSurface = Normalize(surface);
        if (explicitSurface is not null)
        {
            return explicitSurface;
        }

        var court = Normalize(courtType);
        return string.IsNullOrWhiteSpace(court) ? null : court;
    }
}
