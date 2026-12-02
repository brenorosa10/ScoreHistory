namespace ScoreHistory.Api.Models;

public sealed class Goal
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid UserId { get; set; }
    public required string Title { get; set; }
    public required string Metric { get; set; }
    public int Target { get; set; }
    public required string Period { get; set; }
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
}
