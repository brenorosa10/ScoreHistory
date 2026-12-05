using Microsoft.EntityFrameworkCore;
using ScoreHistory.Api.Data;
using ScoreHistory.Api.Models;
using ScoreHistory.Api.Services;
using Xunit;

namespace ScoreHistory.Api.Tests;

public sealed class OpponentRemovalTests
{
    [Fact]
    public async Task Delete_removes_matches_keeps_tournament_name_and_the_other_users_copy()
    {
        await using var db = await CreateDbAsync();
        var owner = new User { Email = "ana@example.com", Name = "Ana", PasswordHash = "x" };
        var other = new User { Email = "bruno@example.com", Name = "Bruno", PasswordHash = "x" };
        var opponent = new Opponent { UserId = owner.Id, Name = "Bruno", Handedness = "Destro", LinkedUserId = other.Id };
        var back = new Opponent { UserId = other.Id, Name = "Ana", Handedness = "Destro", LinkedUserId = owner.Id };
        var mine = new Match { UserId = owner.Id, OpponentId = opponent.Id, Score = "6-4 6-3", Won = true, CourtType = "Saibro" };
        var theirs = new Match { UserId = other.Id, OpponentId = back.Id, Score = "4-6 3-6", Won = false, CourtType = "Saibro", LinkedMatchId = mine.Id };
        mine.LinkedMatchId = theirs.Id;
        var tournament = new Tournament { OwnerUserId = owner.Id, Name = "Etapa", Format = "robin" };
        var participant = new TournamentParticipant
        {
            TournamentId = tournament.Id,
            Name = "Bruno",
            OpponentId = opponent.Id,
            LinkedUserId = other.Id
        };
        var invite = new OpponentInvite { OpponentId = opponent.Id, InviterUserId = owner.Id, TokenHash = "abc", ExpiresAtUtc = DateTime.UtcNow.AddDays(1) };
        db.AddRange(owner, other, opponent, back, mine, theirs, tournament, participant, invite);
        await db.SaveChangesAsync();

        var removed = await OpponentRemoval.DeleteAsync(db, owner.Id, opponent.Id, CancellationToken.None);

        Assert.True(removed);
        Assert.False(await db.Opponents.AnyAsync(item => item.Id == opponent.Id));
        Assert.False(await db.Matches.AnyAsync(item => item.Id == mine.Id));
        var kept = await db.Matches.SingleAsync(item => item.Id == theirs.Id);
        Assert.Null(kept.LinkedMatchId);
        var stillThere = await db.TournamentParticipants.SingleAsync(item => item.Id == participant.Id);
        Assert.Equal("Bruno", stillThere.Name);
        Assert.Null(stillThere.OpponentId);
        Assert.Null(stillThere.LinkedUserId);
        Assert.NotNull(stillThere.PersonId);
        var revoked = await db.OpponentInvites.SingleAsync();
        Assert.NotNull(revoked.RevokedAtUtc);
        var counterpart = await db.Opponents.SingleAsync(item => item.Id == back.Id);
        Assert.Null(counterpart.LinkedUserId);
        Assert.False(await OpponentRemoval.DeleteAsync(db, other.Id, opponent.Id, CancellationToken.None));
    }

    private static async Task<AppDbContext> CreateDbAsync()
    {
        var options = new DbContextOptionsBuilder<AppDbContext>()
            .UseSqlite("Data Source=opponent-removal-tests;Mode=Memory;Cache=Shared")
            .Options;
        var db = new AppDbContext(options);
        await db.Database.OpenConnectionAsync();
        await db.Database.EnsureCreatedAsync();
        return db;
    }
}
