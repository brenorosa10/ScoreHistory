namespace ScoreHistory.Api.Services;

public enum BillAttention
{
    None,
    Soon,
    Overdue
}

public static class RecurringSchedule
{
    public const int SoonDays = 7;

    public static DateOnly DueDate(int year, int month, int dueDay)
    {
        var days = DateTime.DaysInMonth(year, month);
        var day = Math.Clamp(dueDay, 1, days);
        return new DateOnly(year, month, day);
    }

    public static bool PaidFor(int? lastYear, int? lastMonth, int year, int month) =>
        lastYear == year && lastMonth == month;

    /// <summary>
    /// The period that still needs payment: this month when unpaid, otherwise next month.
    /// </summary>
    public static (int Year, int Month, DateOnly Due) OpenPeriod(
        int dueDay,
        int? lastYear,
        int? lastMonth,
        DateOnly today)
    {
        if (!PaidFor(lastYear, lastMonth, today.Year, today.Month))
        {
            return (today.Year, today.Month, DueDate(today.Year, today.Month, dueDay));
        }

        var next = today.AddMonths(1);
        return (next.Year, next.Month, DueDate(next.Year, next.Month, dueDay));
    }

    public static BillAttention Attention(DateOnly due, DateOnly today, int soonDays = SoonDays)
    {
        if (due < today)
        {
            return BillAttention.Overdue;
        }

        if (due <= today.AddDays(soonDays))
        {
            return BillAttention.Soon;
        }

        return BillAttention.None;
    }
}
