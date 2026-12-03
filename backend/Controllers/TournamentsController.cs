using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using ScoreHistory.Api.Auth;
using ScoreHistory.Api.Data;
using ScoreHistory.Api.Models;
using ScoreHistory.Api.Services;

namespace ScoreHistory.Api.Controllers;

[ApiController]
[Authorize]
[Route("api/tournaments")]
public sealed class TournamentsController(AppDbContext db) : ControllerBase
{
    public sealed record CreateRequest(
        string Name,
        string? Sport,
        string? Surface,
        DateOnly? StartsOn,
        DateOnly? EndsOn,
        string Format,
        int? BestOf,
        IReadOnlyList<Guid>? OpponentIds,
        bool IncludeSelf,
        bool Shuffle);

    public sealed record ResultRequest(string Score, Guid WinnerParticipantId);

    [HttpGet]
    public async Task<IActionResult> List(CancellationToken cancellationToken)
    {
        var userId = CurrentUser.GetId(User);
        if (userId is null)
        {
            return Unauthorized();
        }

        var ownedIds = await db.Tournaments.Where(item => item.OwnerUserId == userId).Select(item => item.Id).ToListAsync(cancellationToken);
        var joinedIds = await db.TournamentParticipants
            .Where(item => item.LinkedUserId == userId)
            .Select(item => item.TournamentId)
            .Distinct()
            .ToListAsync(cancellationToken);
        var ids = ownedIds.Concat(joinedIds).Distinct().ToList();
        var rows = await db.Tournaments.Where(item => ids.Contains(item.Id)).OrderByDescending(item => item.CreatedAtUtc).ToListAsync(cancellationToken);
        return Ok(rows.Select(item => new
        {
            item.Id,
            item.Name,
            item.Sport,
            item.Surface,
            item.Status,
            item.Format,
            item.ChampionName,
            role = item.OwnerUserId == userId ? "owner" : "participant"
        }));
    }

    [HttpGet("{id:guid}")]
    public async Task<IActionResult> Get(Guid id, CancellationToken cancellationToken)
    {
        var userId = CurrentUser.GetId(User);
        var tournament = await Load(id, userId, cancellationToken);
        if (tournament is null || userId is null)
        {
            return tournament is null && userId is not null
                ? NotFound(new { message = "Torneio não encontrado." })
                : Unauthorized();
        }

        return Ok(await View(tournament, userId.Value, cancellationToken));
    }

    [HttpPost]
    public async Task<IActionResult> Create([FromBody] CreateRequest request, CancellationToken cancellationToken)
    {
        var userId = CurrentUser.GetId(User);
        if (userId is null)
        {
            return Unauthorized();
        }

        if (string.IsNullOrWhiteSpace(request.Name))
        {
            return BadRequest(new { message = "Informe o nome do torneio." });
        }

        var format = request.Format is "robin" or "single" ? request.Format : null;
        if (format is null)
        {
            return BadRequest(new { message = "Formato inválido." });
        }

        var me = await db.Users.FirstAsync(item => item.Id == userId, cancellationToken);
        var opponents = await db.Opponents
            .Where(item => item.UserId == userId && request.OpponentIds != null && request.OpponentIds.Contains(item.Id))
            .ToListAsync(cancellationToken);
        var participants = new List<TournamentParticipant>();
        if (request.IncludeSelf)
        {
            participants.Add(new TournamentParticipant
            {
                Name = string.IsNullOrWhiteSpace(me.Name) ? "Eu" : me.Name,
                IsOwner = true,
                LinkedUserId = userId
            });
        }

        foreach (var opponent in opponents)
        {
            participants.Add(new TournamentParticipant
            {
                Name = opponent.Name,
                OpponentId = opponent.Id,
                LinkedUserId = opponent.LinkedUserId
            });
        }

        if (participants.Count < 2)
        {
            return BadRequest(new { message = "O torneio precisa de pelo menos 2 participantes." });
        }

        if (request.Shuffle)
        {
            participants = participants.OrderBy(_ => Random.Shared.Next()).ToList();
        }

        for (var i = 0; i < participants.Count; i++)
        {
            participants[i].Seed = i;
        }

        var tournament = new Tournament
        {
            OwnerUserId = userId.Value,
            Name = request.Name.Trim(),
            Sport = string.IsNullOrWhiteSpace(request.Sport) ? null : request.Sport,
            Surface = string.IsNullOrWhiteSpace(request.Surface) ? null : request.Surface,
            StartsOn = request.StartsOn,
            EndsOn = request.EndsOn,
            Format = format,
            BestOf = request.BestOf is 1 or 3 or 5 ? request.BestOf : null
        };
        db.Tournaments.Add(tournament);
        foreach (var participant in participants)
        {
            participant.TournamentId = tournament.Id;
            db.TournamentParticipants.Add(participant);
        }

        var generated = format == "single"
            ? TournamentLogic.SingleElimination(participants.Count)
            : TournamentLogic.RoundRobin(participants.Count);
        foreach (var item in generated)
        {
            var a = item.SeedA is int seedA ? participants[seedA].Id : (Guid?)null;
            var b = item.SeedB is int seedB ? participants[seedB].Id : (Guid?)null;
            var winner = item.Bye ? a : null;
            db.TournamentMatches.Add(new TournamentMatch
            {
                TournamentId = tournament.Id,
                Round = item.Round,
                Slot = item.Slot,
                RoundLabel = item.Label,
                ParticipantAId = a,
                ParticipantBId = b,
                WinnerParticipantId = winner,
                Bye = item.Bye
            });
        }

        await db.SaveChangesAsync(cancellationToken);
        if (format == "single")
        {
            await AdvanceByes(tournament.Id, cancellationToken);
        }

        return Created($"/api/tournaments/{tournament.Id}", await View(tournament, userId.Value, cancellationToken));
    }

    [HttpDelete("{id:guid}")]
    public async Task<IActionResult> Delete(Guid id, CancellationToken cancellationToken)
    {
        var userId = CurrentUser.GetId(User);
        var tournament = await db.Tournaments.FirstOrDefaultAsync(item => item.Id == id && item.OwnerUserId == userId, cancellationToken);
        if (tournament is null)
        {
            return NotFound(new { message = "Torneio não encontrado." });
        }

        db.Tournaments.Remove(tournament);
        await db.SaveChangesAsync(cancellationToken);
        return NoContent();
    }

    [HttpPost("{id:guid}/matches/{matchId:guid}/result")]
    public async Task<IActionResult> Result(Guid id, Guid matchId, [FromBody] ResultRequest request, CancellationToken cancellationToken)
    {
        var userId = CurrentUser.GetId(User);
        if (userId is null)
        {
            return Unauthorized();
        }

        var tournament = await Load(id, userId, cancellationToken);
        if (tournament is null)
        {
            return NotFound(new { message = "Torneio não encontrado." });
        }

        var participants = await db.TournamentParticipants.Where(item => item.TournamentId == id).ToListAsync(cancellationToken);
        var matches = await db.TournamentMatches.Where(item => item.TournamentId == id).ToListAsync(cancellationToken);
        var match = matches.FirstOrDefault(item => item.Id == matchId);
        if (match is null || match.Bye)
        {
            return NotFound(new { message = "Jogo não encontrado." });
        }

        if (match.ParticipantAId is null || match.ParticipantBId is null)
        {
            return BadRequest(new { message = "Os dois jogadores ainda não estão definidos." });
        }

        var a = participants.First(item => item.Id == match.ParticipantAId);
        var b = participants.First(item => item.Id == match.ParticipantBId);
        var isOwner = tournament.OwnerUserId == userId;
        var plays = a.LinkedUserId == userId || b.LinkedUserId == userId;
        if (!isOwner && !plays)
        {
            return BadRequest(new { message = "Você só pode lançar o resultado dos seus jogos." });
        }

        if (request.WinnerParticipantId != a.Id && request.WinnerParticipantId != b.Id)
        {
            return BadRequest(new { message = "O vencedor precisa ser um dos jogadores." });
        }

        var wonForA = request.WinnerParticipantId == a.Id ? true : false;
        var scoreError = ScoreRules.Validate(request.Score, wonForA, tournament.Sport ?? Sports.Tennis);
        if (scoreError is not null)
        {
            return BadRequest(new { message = scoreError });
        }

        if (match.WinnerParticipantId is not null && DownstreamPlayed(matches, match))
        {
            return BadRequest(new { message = "Não dá para corrigir: um jogo seguinte já tem resultado." });
        }

        if (tournament.Format == "single")
        {
            ClearDownstream(matches, match);
        }

        match.Score = request.Score.Trim();
        match.WinnerParticipantId = request.WinnerParticipantId;
        if (tournament.Format == "single")
        {
            PlaceWinner(matches, match, request.WinnerParticipantId);
        }

        await WriteHistory(tournament, match, a, b, request.Score.Trim(), wonForA, cancellationToken);
        await db.SaveChangesAsync(cancellationToken);
        await FinishIfDone(tournament, matches, participants, cancellationToken);
        return Ok(await View(tournament, userId.Value, cancellationToken));
    }

    private async Task<Tournament?> Load(Guid id, Guid? userId, CancellationToken cancellationToken)
    {
        if (userId is null)
        {
            return null;
        }

        var tournament = await db.Tournaments.FirstOrDefaultAsync(item => item.Id == id, cancellationToken);
        if (tournament is null)
        {
            return null;
        }

        if (tournament.OwnerUserId == userId)
        {
            return tournament;
        }

        var joined = await db.TournamentParticipants.AnyAsync(
            item => item.TournamentId == id && item.LinkedUserId == userId,
            cancellationToken);
        return joined ? tournament : null;
    }

    private async Task AdvanceByes(Guid tournamentId, CancellationToken cancellationToken)
    {
        var matches = await db.TournamentMatches.Where(item => item.TournamentId == tournamentId).ToListAsync(cancellationToken);
        foreach (var match in matches.Where(item => item.Bye && item.WinnerParticipantId is not null))
        {
            PlaceWinner(matches, match, match.WinnerParticipantId!.Value);
        }

        await db.SaveChangesAsync(cancellationToken);
    }

    private static void PlaceWinner(List<TournamentMatch> matches, TournamentMatch match, Guid winnerId)
    {
        var next = matches.FirstOrDefault(item => item.Round == match.Round + 1 && item.Slot == match.Slot / 2);
        if (next is null)
        {
            return;
        }

        if (match.Slot % 2 == 0)
        {
            next.ParticipantAId = winnerId;
        }
        else
        {
            next.ParticipantBId = winnerId;
        }
    }

    private static bool DownstreamPlayed(List<TournamentMatch> matches, TournamentMatch match)
    {
        var next = matches.FirstOrDefault(item => item.Round == match.Round + 1 && item.Slot == match.Slot / 2);
        return next?.Score is not null;
    }

    private static void ClearDownstream(List<TournamentMatch> matches, TournamentMatch match)
    {
        var next = matches.FirstOrDefault(item => item.Round == match.Round + 1 && item.Slot == match.Slot / 2);
        if (next is null || next.Score is not null)
        {
            return;
        }

        if (match.Slot % 2 == 0)
        {
            next.ParticipantAId = null;
        }
        else
        {
            next.ParticipantBId = null;
        }

        next.WinnerParticipantId = null;
    }

    private async Task WriteHistory(
        Tournament tournament,
        TournamentMatch fixture,
        TournamentParticipant a,
        TournamentParticipant b,
        string score,
        bool wonForA,
        CancellationToken cancellationToken)
    {
        if (fixture.HistoryMatchId is Guid existingId)
        {
            var existing = await db.Matches.FirstOrDefaultAsync(item => item.Id == existingId, cancellationToken);
            if (existing is not null)
            {
                existing.Score = score;
                existing.Won = wonForA;
                await MatchLinks.ResetAfterEditAsync(db, existing, cancellationToken);
                return;
            }
        }

        if (!a.IsOwner && a.LinkedUserId != tournament.OwnerUserId)
        {
            if (a.LinkedUserId is Guid linkedA && b.LinkedUserId is Guid linkedB)
            {
                await CreateForUser(tournament, linkedA, linkedB, b.Name, score, wonForA, fixture, cancellationToken);
            }

            return;
        }

        var opponentId = b.OpponentId;
        if (opponentId is null && b.LinkedUserId is Guid linked)
        {
            var counterpart = await MatchLinks.EnsureCounterpartAsync(db, tournament.OwnerUserId, linked, b.Name, tournament.Sport ?? Sports.Tennis, cancellationToken);
            opponentId = counterpart.Id;
        }

        if (opponentId is null)
        {
            var createdOpponent = new Opponent
            {
                UserId = tournament.OwnerUserId,
                Name = b.Name,
                Handedness = "Destro",
                Sports = Sports.Add("", tournament.Sport ?? Sports.Tennis)
            };
            db.Opponents.Add(createdOpponent);
            await db.SaveChangesAsync(cancellationToken);
            opponentId = createdOpponent.Id;
            b.OpponentId = createdOpponent.Id;
        }

        var history = new Match
        {
            UserId = tournament.OwnerUserId,
            OpponentId = opponentId.Value,
            Score = score,
            Won = wonForA,
            CourtType = tournament.Surface ?? "",
            Surface = tournament.Surface,
            Sport = tournament.Sport ?? Sports.Tennis,
            PlayedAt = DateTime.UtcNow,
            TournamentId = tournament.Id,
            TournamentName = tournament.Name
        };
        db.Matches.Add(history);
        await db.SaveChangesAsync(cancellationToken);
        fixture.HistoryMatchId = history.Id;
        await MatchLinks.MirrorNewMatchAsync(db, history, confirmed: false, cancellationToken);
    }

    private async Task CreateForUser(
        Tournament tournament,
        Guid userId,
        Guid otherUserId,
        string otherName,
        string score,
        bool won,
        TournamentMatch fixture,
        CancellationToken cancellationToken)
    {
        var opponent = await MatchLinks.EnsureCounterpartAsync(db, userId, otherUserId, otherName, tournament.Sport ?? Sports.Tennis, cancellationToken);
        var history = new Match
        {
            UserId = userId,
            OpponentId = opponent.Id,
            Score = score,
            Won = won,
            CourtType = tournament.Surface ?? "",
            Surface = tournament.Surface,
            Sport = tournament.Sport ?? Sports.Tennis,
            PlayedAt = DateTime.UtcNow,
            TournamentId = tournament.Id,
            TournamentName = tournament.Name
        };
        db.Matches.Add(history);
        await db.SaveChangesAsync(cancellationToken);
        fixture.HistoryMatchId = history.Id;
        await MatchLinks.MirrorNewMatchAsync(db, history, confirmed: false, cancellationToken);
    }

    private async Task FinishIfDone(
        Tournament tournament,
        List<TournamentMatch> matches,
        List<TournamentParticipant> participants,
        CancellationToken cancellationToken)
    {
        if (tournament.Format == "single")
        {
            var final = matches.OrderByDescending(item => item.Round).FirstOrDefault();
            if (final?.WinnerParticipantId is Guid winnerId)
            {
                tournament.Status = "finished";
                tournament.ChampionName = participants.First(item => item.Id == winnerId).Name;
            }
        }
        else if (matches.All(item => item.Bye || item.WinnerParticipantId is not null))
        {
            var table = TournamentLogic.Standings(participants.Count, Played(matches, participants));
            tournament.Status = "finished";
            tournament.ChampionName = participants.First(item => item.Seed == table[0].Seed).Name;
        }

        await db.SaveChangesAsync(cancellationToken);
    }

    private static List<(int A, int B, string Score, int Winner)> Played(List<TournamentMatch> matches, List<TournamentParticipant> participants)
    {
        var rows = new List<(int A, int B, string Score, int Winner)>();
        foreach (var match in matches)
        {
            if (match.Score is null || match.WinnerParticipantId is null || match.ParticipantAId is null || match.ParticipantBId is null)
            {
                continue;
            }

            var a = participants.First(item => item.Id == match.ParticipantAId).Seed;
            var b = participants.First(item => item.Id == match.ParticipantBId).Seed;
            var winner = participants.First(item => item.Id == match.WinnerParticipantId).Seed;
            rows.Add((a, b, match.Score, winner));
        }

        return rows;
    }

    private async Task<object> View(Tournament tournament, Guid userId, CancellationToken cancellationToken)
    {
        var participants = await db.TournamentParticipants.Where(item => item.TournamentId == tournament.Id).OrderBy(item => item.Seed).ToListAsync(cancellationToken);
        var matches = await db.TournamentMatches.Where(item => item.TournamentId == tournament.Id).OrderBy(item => item.Round).ThenBy(item => item.Slot).ToListAsync(cancellationToken);
        var standings = tournament.Format == "robin"
            ? TournamentLogic.Standings(participants.Count, Played(matches, participants))
                .Select(row =>
                {
                    var person = participants.First(item => item.Seed == row.Seed);
                    return new
                    {
                        person.Id,
                        person.Name,
                        row.Played,
                        row.Wins,
                        row.Losses,
                        sets = $"{row.SetsFor}-{row.SetsAgainst}",
                        games = $"{row.GamesFor}-{row.GamesAgainst}",
                        row.Points
                    };
                })
            : null;
        return new
        {
            tournament.Id,
            tournament.Name,
            tournament.Sport,
            tournament.Surface,
            tournament.StartsOn,
            tournament.EndsOn,
            tournament.Format,
            tournament.BestOf,
            tournament.Status,
            tournament.ChampionName,
            isOwner = tournament.OwnerUserId == userId,
            participants = participants.Select(item => new
            {
                item.Id,
                item.Name,
                item.Seed,
                item.IsOwner,
                linked = item.LinkedUserId is not null
            }),
            matches = matches.Select(item => new
            {
                item.Id,
                item.Round,
                item.Slot,
                item.RoundLabel,
                item.ParticipantAId,
                item.ParticipantBId,
                item.WinnerParticipantId,
                item.Score,
                item.Bye,
                canEdit = tournament.OwnerUserId == userId || participants.Any(person =>
                    (person.Id == item.ParticipantAId || person.Id == item.ParticipantBId) && person.LinkedUserId == userId)
            }),
            standings
        };
    }
}
