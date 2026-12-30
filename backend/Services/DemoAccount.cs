using System.Security.Cryptography;

namespace ScoreHistory.Api.Services;

public static class DemoAccount
{
    public const string Email = "admin@scorehistory.local";

    public static async Task ApplyAsync(UserStore users, bool development, string? developmentPassword, CancellationToken cancellationToken = default)
    {
        if (development)
        {
            if (string.IsNullOrWhiteSpace(developmentPassword))
            {
                return;
            }

            if (await users.FindByEmailAsync(Email, cancellationToken) is null)
            {
                await users.CreateAsync(Email, developmentPassword, "Admin", cancellationToken);
            }

            return;
        }

        var existing = await users.FindByEmailAsync(Email, cancellationToken);
        if (existing is null)
        {
            return;
        }

        var random = Convert.ToBase64String(RandomNumberGenerator.GetBytes(32));
        await users.SetPasswordAsync(existing, random, cancellationToken);
    }
}
