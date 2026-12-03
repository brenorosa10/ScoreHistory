namespace ScoreHistory.Api.Models;

public sealed class Tournament
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid OwnerUserId { get; set; }
    public required string Name { get; set; }
    public string? Sport { get; set; }
    public string? Surface { get; set; }
    public DateOnly? StartsOn { get; set; }
    public DateOnly? EndsOn { get; set; }
    public required string Format { get; set; }
    public int? BestOf { get; set; }
    public string Status { get; set; } = "ongoing";
    public string? ChampionName { get; set; }
    public DateTime CreatedAtUtc { get; set; } = DateTime.UtcNow;
}

public sealed class TournamentCategory
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid TournamentId { get; set; }
    public required string Name { get; set; }
    public required string Format { get; set; }
    public int? BestOf { get; set; }
    public string Status { get; set; } = "ongoing";
    public string? ChampionName { get; set; }
    public int SortOrder { get; set; }
}

public sealed class TournamentPerson
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid UserId { get; set; }
    public required string Name { get; set; }
}

public sealed class TournamentParticipant
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid TournamentId { get; set; }
    public Guid? CategoryId { get; set; }
    public Guid? PersonId { get; set; }
    public required string Name { get; set; }
    public Guid? OpponentId { get; set; }
    public Guid? LinkedUserId { get; set; }
    public bool IsOwner { get; set; }
    public int Seed { get; set; }
    public bool Withdrawn { get; set; }
    public string? WithdrawalMode { get; set; }
}

public sealed class TournamentMatch
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid TournamentId { get; set; }
    public Guid? CategoryId { get; set; }
    public int Round { get; set; }
    public int Slot { get; set; }
    public string RoundLabel { get; set; } = "";
    public Guid? ParticipantAId { get; set; }
    public Guid? ParticipantBId { get; set; }
    public Guid? WinnerParticipantId { get; set; }
    public string? Score { get; set; }
    public bool Bye { get; set; }
    public bool Walkover { get; set; }
    public bool Voided { get; set; }
    public Guid? HistoryMatchId { get; set; }
}
