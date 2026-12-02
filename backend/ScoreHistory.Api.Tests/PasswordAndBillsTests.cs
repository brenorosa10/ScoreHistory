using ScoreHistory.Api.Services;
using Xunit;

namespace ScoreHistory.Api.Tests;

public class PasswordAndBillsTests
{
    [Fact]
    public void Token_hash_does_not_keep_the_raw_value()
    {
        var raw = TokenHash.NewToken();
        var hash = TokenHash.Sha256(raw);
        Assert.NotEqual(raw, hash);
        Assert.Equal(64, hash.Length);
        Assert.Equal(hash, TokenHash.Sha256(raw));
    }

    [Fact]
    public void Forgot_password_limiter_blocks_after_the_window_fills()
    {
        var limiter = new ForgotPasswordLimiter(2, TimeSpan.FromMinutes(15));
        var now = new DateTime(2026, 12, 2, 12, 0, 0, DateTimeKind.Utc);
        Assert.True(limiter.Allow("1.1.1.1", now));
        Assert.True(limiter.Allow("1.1.1.1", now));
        Assert.False(limiter.Allow("1.1.1.1", now));
        Assert.True(limiter.Allow("1.1.1.1", now.AddMinutes(16)));
    }

    [Fact]
    public void Unpaid_bill_before_due_day_is_soon_and_after_is_overdue()
    {
        var today = new DateOnly(2026, 12, 2);
        var open = RecurringSchedule.OpenPeriod(8, null, null, today);
        Assert.Equal(BillAttention.Soon, RecurringSchedule.Attention(open.Due, today));

        var late = RecurringSchedule.OpenPeriod(1, null, null, today);
        Assert.Equal(BillAttention.Overdue, RecurringSchedule.Attention(late.Due, today));
    }

    [Fact]
    public void Paid_month_moves_attention_to_the_next_due_date()
    {
        var today = new DateOnly(2026, 12, 20);
        var open = RecurringSchedule.OpenPeriod(5, 2026, 12, today);
        Assert.Equal(2027, open.Year);
        Assert.Equal(1, open.Month);
        Assert.Equal(BillAttention.None, RecurringSchedule.Attention(open.Due, today));
    }
}
