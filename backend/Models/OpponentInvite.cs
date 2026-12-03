namespace ScoreHistory.Api.Models;

public sealed class OpponentInvite
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid OpponentId { get; set; }
    public Guid InviterUserId { get; set; }
    public required string TokenHash { get; set; }
    public DateTime ExpiresAtUtc { get; set; }
    public DateTime? RevokedAtUtc { get; set; }
    public DateTime CreatedAtUtc { get; set; } = DateTime.UtcNow;
}
