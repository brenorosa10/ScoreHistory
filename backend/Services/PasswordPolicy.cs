namespace ScoreHistory.Api.Services;

public static class PasswordPolicy
{
    public const int MinLength = 8;

    public static string? Error(string? password) =>
        string.IsNullOrEmpty(password) || password.Length < MinLength
            ? "A senha deve ter pelo menos 8 caracteres."
            : null;
}
