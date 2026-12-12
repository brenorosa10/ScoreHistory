namespace ScoreHistory.Api.Models;

public sealed class Match
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid UserId { get; set; }
    public Guid OpponentId { get; set; }
    public Guid? ClientRequestId { get; set; }
    public DateTime PlayedAt { get; set; } = DateTime.UtcNow;
    public required string Score { get; set; }
    public bool? Won { get; set; }
    public required string CourtType { get; set; }
    public string? Surface { get; set; }
    public string Sport { get; set; } = "Tênis";
    public string? PartnerName { get; set; }
    public Guid? PartnerId { get; set; }
    public string? SecondOpponentName { get; set; }
    public Guid? SecondOpponentId { get; set; }
    public Guid? RacketId { get; set; }
    public int? DurationMinutes { get; set; }
    public decimal? DistanceKm { get; set; }
    public int? Calories { get; set; }
    public int? AvgHeartRate { get; set; }
    public string MatchType { get; set; } = "singles";
    public Guid? LinkedMatchId { get; set; }
    public string? ConfirmationStatus { get; set; }
    public string? ConfirmationNote { get; set; }
    public Guid? AwaitingUserId { get; set; }
    public Guid? TournamentId { get; set; }
    public string? TournamentName { get; set; }
    public string? Notes { get; set; }
    public string? Strengths { get; set; }
    public string? Weaknesses { get; set; }
    public string? OpponentStrengths { get; set; }
    public string? OpponentWeaknesses { get; set; }

    public Opponent? Opponent { get; set; }
    public Opponent? Partner { get; set; }
    public Opponent? SecondOpponent { get; set; }
    public Racket? Racket { get; set; }
}
