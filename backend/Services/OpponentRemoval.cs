using Microsoft.EntityFrameworkCore;
using ScoreHistory.Api.Data;
using ScoreHistory.Api.Models;

namespace ScoreHistory.Api.Services;

public static class OpponentRemoval
{
    public static async Task<bool> DeleteAsync(AppDbContext db, Guid userId, Guid opponentId, CancellationToken cancellationToken)
    {
        var opponent = await db.Opponents.FirstOrDefaultAsync(
            item => item.Id == opponentId && item.UserId == userId,
            cancellationToken);
        if (opponent is null)
        {
            return false;
        }

        var invites = await db.OpponentInvites
            .Where(item => item.OpponentId == opponent.Id && item.RevokedAtUtc == null)
            .ToListAsync(cancellationToken);
        foreach (var invite in invites)
        {
            invite.RevokedAtUtc = DateTime.UtcNow;
        }

        if (opponent.LinkedUserId is Guid linked)
        {
            var back = await db.Opponents.FirstOrDefaultAsync(
                item => item.UserId == linked && item.LinkedUserId == userId,
                cancellationToken);
            opponent.LinkedUserId = null;
            if (back is not null)
            {
                back.LinkedUserId = null;
            }
        }

        var matches = await db.Matches
            .Where(item => item.UserId == userId && item.OpponentId == opponent.Id)
            .ToListAsync(cancellationToken);
        foreach (var match in matches)
        {
            await MatchLinks.UnlinkOnDeleteAsync(db, match, cancellationToken);
        }

        var removedIds = matches.Select(item => item.Id).ToHashSet();
        if (removedIds.Count > 0)
        {
            var ids = removedIds.ToList();
            var fixtures = await db.TournamentMatches
                .Where(item => item.HistoryMatchId != null && ids.Contains(item.HistoryMatchId.Value))
                .ToListAsync(cancellationToken);
            foreach (var fixture in fixtures)
            {
                fixture.HistoryMatchId = null;
            }
        }

        db.Matches.RemoveRange(matches);

        var participants = await db.TournamentParticipants
            .Where(item => item.OpponentId == opponent.Id)
            .ToListAsync(cancellationToken);
        foreach (var participant in participants)
        {
            var person = await db.TournamentPeople.FirstOrDefaultAsync(
                item => item.UserId == userId && item.Name.ToLower() == participant.Name.ToLower(),
                cancellationToken);
            if (person is null)
            {
                person = new TournamentPerson { UserId = userId, Name = participant.Name };
                db.TournamentPeople.Add(person);
            }

            participant.PersonId = person.Id;
            participant.OpponentId = null;
            participant.LinkedUserId = null;
        }

        db.Opponents.Remove(opponent);
        await db.SaveChangesAsync(cancellationToken);
        return true;
    }
}
