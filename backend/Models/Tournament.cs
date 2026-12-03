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
    public string? PublicToken { get; set; }
    public Guid? CircuitId { get; set; }
    public int StageOrder { get; set; }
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
    public int GroupCount { get; set; } = 1;
    public int QualifyCount { get; set; } = 1;
    public bool SuperTiebreak { get; set; }
}

public sealed class Circuit
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid UserId { get; set; }
    public required string Name { get; set; }
    public string PointsJson { get; set; } = """{"Campeão":100,"Finalista":70,"Semifinal":50,"Quartas":30,"Oitavas":15,"Grupo":10,"W.O.":0}""";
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
    public int? GroupIndex { get; set; }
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
    public int? GameNumber { get; set; }
    public DateOnly? ScheduledOn { get; set; }
    public string? StartTime { get; set; }
    public string? Court { get; set; }
    public string Phase { get; set; } = "main";
    public Guid? HistoryMatchId { get; set; }
}
