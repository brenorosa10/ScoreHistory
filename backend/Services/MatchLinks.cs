using Microsoft.EntityFrameworkCore;
using ScoreHistory.Api.Data;
using ScoreHistory.Api.Models;

namespace ScoreHistory.Api.Services;

public static class MatchLinks
{
    public const string Pending = "pending";
    public const string Confirmed = "confirmed";
    public const string Contested = "contested";

    public static async Task MirrorNewMatchAsync(AppDbContext db, Match source, bool confirmed, CancellationToken cancellationToken)
    {
        if (source.LinkedMatchId is not null)
        {
            return;
        }

        var opponent = source.Opponent ?? await db.Opponents.FirstAsync(item => item.Id == source.OpponentId, cancellationToken);
        if (opponent.LinkedUserId is not Guid otherUserId || otherUserId == source.UserId)
        {
            return;
        }

        var already = await db.Matches.AnyAsync(
            item => item.UserId == otherUserId && item.LinkedMatchId == source.Id,
            cancellationToken);
        if (already)
        {
            return;
        }

        var inviter = await db.Users.FirstAsync(item => item.Id == source.UserId, cancellationToken);
        var counterpart = await EnsureCounterpartAsync(
            db,
            otherUserId,
            source.UserId,
            string.IsNullOrWhiteSpace(inviter.Name) ? inviter.Email : inviter.Name!,
            source.Sport,
            cancellationToken);
        var mirror = new Match
        {
            UserId = otherUserId,
            OpponentId = counterpart.Id,
            Opponent = counterpart,
            Score = ScoreMirror.Invert(source.Score),
            Won = ScoreMirror.InvertWon(source.Won),
            CourtType = source.CourtType,
            Surface = source.Surface,
            Sport = source.Sport,
            PlayedAt = source.PlayedAt,
            LinkedMatchId = source.Id,
            ConfirmationStatus = confirmed ? Confirmed : Pending,
            AwaitingUserId = confirmed ? null : otherUserId,
            TournamentId = source.TournamentId,
            TournamentName = source.TournamentName
        };
        source.LinkedMatchId = mirror.Id;
        source.ConfirmationStatus = confirmed ? Confirmed : Pending;
        source.AwaitingUserId = confirmed ? null : otherUserId;
        db.Matches.Add(mirror);
        await db.SaveChangesAsync(cancellationToken);
    }

    public static async Task ResetAfterEditAsync(AppDbContext db, Match source, CancellationToken cancellationToken)
    {
        if (source.LinkedMatchId is not Guid linkedId)
        {
            return;
        }

        var other = await db.Matches.FirstOrDefaultAsync(item => item.Id == linkedId, cancellationToken);
        if (other is null)
        {
            source.LinkedMatchId = null;
            source.ConfirmationStatus = null;
            source.AwaitingUserId = null;
            return;
        }

        other.Score = ScoreMirror.Invert(source.Score);
        other.Won = ScoreMirror.InvertWon(source.Won);
        other.PlayedAt = source.PlayedAt;
        other.CourtType = source.CourtType;
        other.Surface = source.Surface;
        other.Sport = source.Sport;
        source.ConfirmationStatus = Pending;
        other.ConfirmationStatus = Pending;
        source.AwaitingUserId = other.UserId;
        other.AwaitingUserId = other.UserId;
        source.ConfirmationNote = null;
        other.ConfirmationNote = null;
        await db.SaveChangesAsync(cancellationToken);
    }

    public static async Task UnlinkOnDeleteAsync(AppDbContext db, Match source, CancellationToken cancellationToken)
    {
        if (source.LinkedMatchId is not Guid linkedId)
        {
            return;
        }

        var other = await db.Matches.FirstOrDefaultAsync(item => item.Id == linkedId, cancellationToken);
        if (other is not null)
        {
            other.LinkedMatchId = null;
            other.ConfirmationStatus = null;
            other.AwaitingUserId = null;
        }
    }

    public static async Task<Opponent> EnsureCounterpartAsync(
        AppDbContext db,
        Guid ownerUserId,
        Guid linkedUserId,
        string name,
        string sport,
        CancellationToken cancellationToken)
    {
        var existing = await db.Opponents.FirstOrDefaultAsync(
            item => item.UserId == ownerUserId && item.LinkedUserId == linkedUserId,
            cancellationToken);
        if (existing is not null)
        {
            return existing;
        }

        var created = new Opponent
        {
            UserId = ownerUserId,
            Name = name.Trim(),
            Handedness = "Destro",
            Sports = Sports.Add("", sport),
            LinkedUserId = linkedUserId
        };
        db.Opponents.Add(created);
        await db.SaveChangesAsync(cancellationToken);
        return created;
    }
}
