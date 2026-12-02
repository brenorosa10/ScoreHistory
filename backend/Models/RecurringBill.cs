namespace ScoreHistory.Api.Models;

public sealed class RecurringBill
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid UserId { get; set; }
    public required string Label { get; set; }
    public required string Category { get; set; }
    public decimal Amount { get; set; }
    public int DueDay { get; set; }
    public bool Active { get; set; } = true;
    public int? LastPaidYear { get; set; }
    public int? LastPaidMonth { get; set; }
}
