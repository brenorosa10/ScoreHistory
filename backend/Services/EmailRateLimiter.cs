using System.Threading.RateLimiting;

namespace ScoreHistory.Api.Services;

public sealed class EmailRateLimiter
{
    public const string TooManyMessage = "Muitas tentativas. Tente novamente em alguns minutos.";

    private readonly PartitionedRateLimiter<string> _limiter;

    public EmailRateLimiter()
        : this(8, TimeSpan.FromMinutes(15))
    {
    }

    public EmailRateLimiter(int permitLimit, TimeSpan window)
    {
        _limiter = PartitionedRateLimiter.Create<string, string>(key =>
            RateLimitPartition.GetFixedWindowLimiter(key, _ => new FixedWindowRateLimiterOptions
            {
                PermitLimit = permitLimit,
                Window = window,
                QueueLimit = 0
            }));
    }

    public async Task<bool> AllowAsync(string? email)
    {
        var key = string.IsNullOrWhiteSpace(email) ? "unknown" : UserStore.NormalizeEmail(email);
        using var lease = await _limiter.AcquireAsync(key);
        return lease.IsAcquired;
    }
}
