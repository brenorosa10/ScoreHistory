using System.Globalization;

namespace ScoreHistory.Api.Services;

public static class MatchEffort
{
    public const int MaxMinutes = 24 * 60;
    public const decimal MaxKm = 9999.99m;
    public const int MaxCalories = 20000;
    public const int MinHeartRate = 30;
    public const int MaxHeartRate = 250;

    public static string? Validate(int? minutes, decimal? kilometers, int? calories, int? heartRate = null)
    {
        if (minutes is < 0 or > MaxMinutes)
        {
            return "Duração inválida.";
        }

        if (kilometers is < 0 or > MaxKm)
        {
            return "Quilometragem inválida.";
        }

        if (calories is < 0 or > MaxCalories)
        {
            return "Calorias inválidas.";
        }

        if (heartRate is < MinHeartRate or > MaxHeartRate)
        {
            return "Frequência cardíaca inválida.";
        }

        return null;
    }

    public static bool TryMinutes(string? raw, out int? minutes, out string? error)
    {
        minutes = null;
        error = null;
        if (string.IsNullOrWhiteSpace(raw))
        {
            return true;
        }

        var text = raw.Trim().ToLowerInvariant().Replace(" ", "");
        int value;
        if (text.Contains(':'))
        {
            var parts = text.Split(':');
            if (parts.Length != 2 || !int.TryParse(parts[0], out var hours) || !int.TryParse(parts[1], out var mins) || hours < 0 || mins is < 0 or > 59)
            {
                error = "Duração inválida.";
                return false;
            }

            value = hours * 60 + mins;
        }
        else if (!int.TryParse(text, NumberStyles.None, CultureInfo.InvariantCulture, out value))
        {
            error = "Duração inválida.";
            return false;
        }

        error = Validate(value, null, null);
        if (error is not null)
        {
            return false;
        }

        minutes = value;
        return true;
    }

    public static bool TryKilometers(string? raw, out decimal? kilometers, out string? error)
    {
        kilometers = null;
        error = null;
        if (string.IsNullOrWhiteSpace(raw))
        {
            return true;
        }

        var text = raw.Trim().Replace(" ", "").Replace("km", "", StringComparison.OrdinalIgnoreCase);
        if (text.Count(character => character is ',' or '.') > 1)
        {
            error = "Quilometragem inválida.";
            return false;
        }

        text = text.Replace(',', '.');
        if (!decimal.TryParse(text, NumberStyles.Number, CultureInfo.InvariantCulture, out var value))
        {
            error = "Quilometragem inválida.";
            return false;
        }

        value = decimal.Round(value, 2, MidpointRounding.AwayFromZero);
        error = Validate(null, value, null);
        if (error is not null)
        {
            return false;
        }

        kilometers = value;
        return true;
    }

    public static bool TryCalories(string? raw, out int? calories, out string? error)
    {
        calories = null;
        error = null;
        if (string.IsNullOrWhiteSpace(raw))
        {
            return true;
        }

        var text = raw.Trim().Replace("kcal", "", StringComparison.OrdinalIgnoreCase).Trim();
        if (!int.TryParse(text, NumberStyles.None, CultureInfo.InvariantCulture, out var value))
        {
            error = "Calorias inválidas.";
            return false;
        }

        error = Validate(null, null, value);
        if (error is not null)
        {
            return false;
        }

        calories = value;
        return true;
    }

    public static bool TryHeartRate(string? raw, out int? heartRate, out string? error)
    {
        heartRate = null;
        error = null;
        if (string.IsNullOrWhiteSpace(raw))
        {
            return true;
        }

        var text = raw.Trim().Replace("bpm", "", StringComparison.OrdinalIgnoreCase).Trim();
        if (!int.TryParse(text, NumberStyles.None, CultureInfo.InvariantCulture, out var value))
        {
            error = "Frequência cardíaca inválida.";
            return false;
        }

        error = Validate(null, null, null, value);
        if (error is not null)
        {
            return false;
        }

        heartRate = value;
        return true;
    }
}
