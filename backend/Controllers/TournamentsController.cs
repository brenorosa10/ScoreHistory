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
    public sealed record CategoryInput(
        string Name,
        string Format,
        int? BestOf,
        IReadOnlyList<Guid>? OpponentIds,
        IReadOnlyList<Guid>? PersonIds,
        IReadOnlyList<string>? GuestNames,
        bool IncludeSelf,
        bool Shuffle,
        int GroupCount = 2,
        int QualifyCount = 2,
        bool SuperTiebreak = false);

    public sealed record CreateRequest(
        string Name,
        string? Sport,
        string? Surface,
        DateOnly? StartsOn,
        DateOnly? EndsOn,
        string? Format,
        int? BestOf,
        IReadOnlyList<Guid>? OpponentIds,
        bool IncludeSelf,
        bool Shuffle,
        IReadOnlyList<CategoryInput>? Categories);

    public sealed record ResultRequest(string Score, Guid WinnerParticipantId, bool Walkover = false);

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
            item.StartsOn,
            item.EndsOn,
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

        var inputs = request.Categories is { Count: > 0 }
            ? request.Categories
            : [new CategoryInput("Geral", request.Format ?? "", request.BestOf, request.OpponentIds, [], [], request.IncludeSelf, request.Shuffle)];
        if (inputs.Any(item => item.Format is not ("single" or "robin" or "groups")))
        {
            return BadRequest(new { message = "Formato inválido." });
        }

        if (inputs.Any(item => string.IsNullOrWhiteSpace(item.Name)))
        {
            return BadRequest(new { message = "Informe o nome de cada categoria." });
        }

        var me = await db.Users.FirstAsync(item => item.Id == userId, cancellationToken);
        var tournament = new Tournament
        {
            OwnerUserId = userId.Value,
            Name = request.Name.Trim(),
            Sport = string.IsNullOrWhiteSpace(request.Sport) ? null : request.Sport,
            Surface = string.IsNullOrWhiteSpace(request.Surface) ? null : request.Surface,
            StartsOn = request.StartsOn,
            EndsOn = request.EndsOn,
            Format = inputs[0].Format,
            BestOf = inputs[0].BestOf is 1 or 3 or 5 ? inputs[0].BestOf : null
        };
        db.Tournaments.Add(tournament);
        var order = 0;
        foreach (var input in inputs)
        {
            var category = new TournamentCategory
            {
                TournamentId = tournament.Id,
                Name = input.Name.Trim(),
                Format = input.Format,
                BestOf = input.BestOf is 1 or 3 or 5 ? input.BestOf : null,
                SortOrder = order++,
                GroupCount = Math.Max(1, input.GroupCount),
                QualifyCount = Math.Max(1, input.QualifyCount),
                SuperTiebreak = input.SuperTiebreak
            };
            db.TournamentCategories.Add(category);
            var built = await BuildParticipants(userId.Value, me, tournament.Id, category.Id, input, cancellationToken);
            if (built is null)
            {
                return BadRequest(new { message = $"A categoria {category.Name} precisa de pelo menos 2 participantes." });
            }

            foreach (var participant in built)
            {
                db.TournamentParticipants.Add(participant);
            }

            AddFixtures(tournament.Id, category, built);
        }

        await db.SaveChangesAsync(cancellationToken);
        await AdvanceByes(tournament.Id, cancellationToken);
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
        if (!request.Walkover)
        {
            var scoreError = ScoreRules.Validate(request.Score, wonForA, tournament.Sport ?? Sports.Tennis);
            if (scoreError is not null)
            {
                return BadRequest(new { message = scoreError });
            }
        }

        if (match.WinnerParticipantId is not null && DownstreamPlayed(matches, match))
        {
            return BadRequest(new { message = "Não dá para corrigir: um jogo seguinte já tem resultado." });
        }

        var category = await db.TournamentCategories.FirstOrDefaultAsync(item => item.Id == match.CategoryId, cancellationToken);
        var single = category?.Format == "single" || (category is null && tournament.Format == "single");
        if (single)
        {
            ClearDownstream(matches, match);
        }

        match.Score = request.Walkover ? "W.O." : request.Score.Trim();
        match.Walkover = request.Walkover;
        match.WinnerParticipantId = request.WinnerParticipantId;
        if (single || match.Phase == "knockout")
        {
            PlaceWinner(matches, match, request.WinnerParticipantId);
        }

        if (category?.Format == "groups")
        {
            StageSheets.SyncKnockout(category, participants, matches);
        }

        if (!request.Walkover)
        {
            await WriteHistory(tournament, match, a, b, request.Score.Trim(), wonForA, cancellationToken);
        }
        await db.SaveChangesAsync(cancellationToken);
        await FinishIfDone(tournament, matches, participants, cancellationToken);
        return Ok(await View(tournament, userId.Value, cancellationToken));
    }

    private async Task<List<TournamentParticipant>?> BuildParticipants(
        Guid userId,
        User me,
        Guid tournamentId,
        Guid categoryId,
        CategoryInput input,
        CancellationToken cancellationToken)
    {
        var participants = new List<TournamentParticipant>();
        if (input.IncludeSelf)
        {
            participants.Add(new TournamentParticipant
            {
                TournamentId = tournamentId,
                CategoryId = categoryId,
                Name = string.IsNullOrWhiteSpace(me.Name) ? "Eu" : me.Name,
                IsOwner = true,
                LinkedUserId = userId
            });
        }

        var opponents = await db.Opponents
            .Where(item => item.UserId == userId && input.OpponentIds != null && input.OpponentIds.Contains(item.Id))
            .ToListAsync(cancellationToken);
        foreach (var opponent in opponents)
        {
            participants.Add(new TournamentParticipant
            {
                TournamentId = tournamentId,
                CategoryId = categoryId,
                Name = opponent.Name,
                OpponentId = opponent.Id,
                LinkedUserId = opponent.LinkedUserId
            });
        }

        var people = await db.TournamentPeople
            .Where(item => item.UserId == userId && input.PersonIds != null && input.PersonIds.Contains(item.Id))
            .ToListAsync(cancellationToken);
        foreach (var person in people)
        {
            participants.Add(new TournamentParticipant
            {
                TournamentId = tournamentId,
                CategoryId = categoryId,
                Name = person.Name,
                PersonId = person.Id
            });
        }

        foreach (var raw in input.GuestNames ?? [])
        {
            var name = raw.Trim();
            if (name.Length == 0)
            {
                continue;
            }

            var person = await db.TournamentPeople.FirstOrDefaultAsync(
                item => item.UserId == userId && item.Name.ToLower() == name.ToLower(),
                cancellationToken);
            if (person is null)
            {
                person = new TournamentPerson { UserId = userId, Name = name };
                db.TournamentPeople.Add(person);
                await db.SaveChangesAsync(cancellationToken);
            }

            if (participants.Any(item => item.PersonId == person.Id || string.Equals(item.Name, person.Name, StringComparison.OrdinalIgnoreCase)))
            {
                continue;
            }

            participants.Add(new TournamentParticipant
            {
                TournamentId = tournamentId,
                CategoryId = categoryId,
                Name = person.Name,
                PersonId = person.Id
            });
        }

        if (participants.Count < 2)
        {
            return null;
        }

        if (input.Shuffle)
        {
            participants = participants.OrderBy(_ => Random.Shared.Next()).ToList();
        }

        for (var i = 0; i < participants.Count; i++)
        {
            participants[i].Seed = i;
        }

        return participants;
    }

    private void AddFixtures(Guid tournamentId, TournamentCategory category, List<TournamentParticipant> participants)
    {
        if (category.Format == "groups")
        {
            var groups = StageLogic.SnakeGroups(participants.Count, category.GroupCount);
            for (var i = 0; i < participants.Count; i++)
            {
                participants[i].GroupIndex = groups[i];
            }

            foreach (var fixture in StageLogic.GroupFixtures(groups))
            {
                db.TournamentMatches.Add(new TournamentMatch
                {
                    TournamentId = tournamentId,
                    CategoryId = category.Id,
                    Round = fixture.Round,
                    Slot = fixture.Slot,
                    RoundLabel = $"Grupo {(char)('A' + fixture.Group)}",
                    ParticipantAId = participants[fixture.A].Id,
                    ParticipantBId = participants[fixture.B].Id,
                    Phase = "group"
                });
            }

            foreach (var slot in StageLogic.Knockout(category.GroupCount, category.QualifyCount))
            {
                db.TournamentMatches.Add(new TournamentMatch
                {
                    TournamentId = tournamentId,
                    CategoryId = category.Id,
                    Round = 100 + slot.Round,
                    Slot = slot.Slot,
                    RoundLabel = slot.Label,
                    Phase = "knockout"
                });
            }

            return;
        }

        var generated = category.Format == "single"
            ? TournamentLogic.SingleElimination(participants.Count)
            : TournamentLogic.RoundRobin(participants.Count);
        foreach (var item in generated)
        {
            var a = item.SeedA is int seedA ? participants[seedA].Id : (Guid?)null;
            var b = item.SeedB is int seedB ? participants[seedB].Id : (Guid?)null;
            db.TournamentMatches.Add(new TournamentMatch
            {
                TournamentId = tournamentId,
                CategoryId = category.Id,
                Round = item.Round,
                Slot = item.Slot,
                RoundLabel = item.Label,
                ParticipantAId = a,
                ParticipantBId = b,
                WinnerParticipantId = item.Bye ? a : null,
                Bye = item.Bye,
                Phase = "main"
            });
        }
    }

    [HttpGet("people")]
    public async Task<IActionResult> People(CancellationToken cancellationToken)
    {
        var userId = CurrentUser.GetId(User);
        if (userId is null)
        {
            return Unauthorized();
        }

        var rows = await db.TournamentPeople.Where(item => item.UserId == userId).OrderBy(item => item.Name).ToListAsync(cancellationToken);
        return Ok(rows.Select(item => new { item.Id, item.Name }));
    }

    [HttpPost("{id:guid}/participants/{participantId:guid}/opponent")]
    public async Task<IActionResult> AddOpponent(Guid id, Guid participantId, CancellationToken cancellationToken)
    {
        var userId = CurrentUser.GetId(User);
        if (userId is null)
        {
            return Unauthorized();
        }

        var participant = await db.TournamentParticipants.FirstOrDefaultAsync(
            item => item.Id == participantId && item.TournamentId == id,
            cancellationToken);
        var tournament = await db.Tournaments.FirstOrDefaultAsync(item => item.Id == id && item.OwnerUserId == userId, cancellationToken);
        if (participant is null || tournament is null)
        {
            return NotFound(new { message = "Participante não encontrado." });
        }

        if (participant.OpponentId is null && !participant.IsOwner)
        {
            var opponent = new Opponent
            {
                UserId = userId.Value,
                Name = participant.Name,
                Handedness = "Destro",
                Sports = Sports.Add("", tournament.Sport ?? Sports.Tennis)
            };
            db.Opponents.Add(opponent);
            await db.SaveChangesAsync(cancellationToken);
            var siblings = await db.TournamentParticipants
                .Where(item => item.TournamentId == id && item.Name == participant.Name && item.OpponentId == null && !item.IsOwner)
                .ToListAsync(cancellationToken);
            foreach (var sibling in siblings)
            {
                sibling.OpponentId = opponent.Id;
            }
        }

        await db.SaveChangesAsync(cancellationToken);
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
        var next = matches.FirstOrDefault(item => item.CategoryId == match.CategoryId && item.Round == match.Round + 1 && item.Slot == match.Slot / 2);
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
        var next = matches.FirstOrDefault(item => item.CategoryId == match.CategoryId && item.Round == match.Round + 1 && item.Slot == match.Slot / 2);
        return next?.Score is not null;
    }

    private static void ClearDownstream(List<TournamentMatch> matches, TournamentMatch match)
    {
        var next = matches.FirstOrDefault(item => item.CategoryId == match.CategoryId && item.Round == match.Round + 1 && item.Slot == match.Slot / 2);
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

        var ownerSide = a.IsOwner ? a : b.IsOwner ? b : null;
        if (ownerSide is null)
        {
            return;
        }

        var other = ownerSide.Id == a.Id ? b : a;
        var ownerWon = ownerSide.Id == a.Id ? wonForA : !wonForA;
        var ownerScore = ownerSide.Id == a.Id ? score : ScoreMirror.Invert(score);
        var opponentId = other.OpponentId;
        if (opponentId is null && other.LinkedUserId is Guid linked)
        {
            var counterpart = await MatchLinks.EnsureCounterpartAsync(db, tournament.OwnerUserId, linked, b.Name, tournament.Sport ?? Sports.Tennis, cancellationToken);
            opponentId = counterpart.Id;
        }

        if (opponentId is null)
        {
            var createdOpponent = new Opponent
            {
                UserId = tournament.OwnerUserId,
                Name = other.Name,
                Handedness = "Destro",
                Sports = Sports.Add("", tournament.Sport ?? Sports.Tennis)
            };
            db.Opponents.Add(createdOpponent);
            await db.SaveChangesAsync(cancellationToken);
            opponentId = createdOpponent.Id;
            other.OpponentId = createdOpponent.Id;
        }

        var history = new Match
        {
            UserId = tournament.OwnerUserId,
            OpponentId = opponentId.Value,
            Score = ownerScore,
            Won = ownerWon,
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
        var categories = await db.TournamentCategories.Where(item => item.TournamentId == tournament.Id).ToListAsync(cancellationToken);
        foreach (var category in categories)
        {
            var categoryMatches = matches.Where(item => item.CategoryId == category.Id).ToList();
            var categoryPlayers = participants.Where(item => item.CategoryId == category.Id).ToList();
            if (category.Format == "single")
            {
                var final = categoryMatches.OrderByDescending(item => item.Round).FirstOrDefault();
                if (final?.WinnerParticipantId is Guid winnerId)
                {
                    category.Status = "finished";
                    category.ChampionName = categoryPlayers.First(item => item.Id == winnerId).Name;
                }
            }
            else if (categoryMatches.Count > 0 && categoryMatches.All(item => item.Bye || item.WinnerParticipantId is not null))
            {
                var table = TournamentLogic.Standings(categoryPlayers.Count, Played(categoryMatches, categoryPlayers));
                category.Status = "finished";
                category.ChampionName = categoryPlayers.First(item => item.Seed == table[0].Seed).Name;
            }
        }

        if (categories.Count > 0 && categories.All(item => item.Status == "finished"))
        {
            tournament.Status = "finished";
            tournament.ChampionName = string.Join(", ", categories.Select(item => $"{item.Name}: {item.ChampionName}"));
        }

        await db.SaveChangesAsync(cancellationToken);
    }

    private static List<(int A, int B, string Score, int Winner)> Played(List<TournamentMatch> matches, List<TournamentParticipant> participants)
    {
        var rows = new List<(int A, int B, string Score, int Winner)>();
        foreach (var match in matches)
        {
            if (match.Voided || match.Score is null || match.WinnerParticipantId is null || match.ParticipantAId is null || match.ParticipantBId is null)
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
        var categories = await db.TournamentCategories.Where(item => item.TournamentId == tournament.Id).OrderBy(item => item.SortOrder).ToListAsync(cancellationToken);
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
            tournament.CircuitId,
            isOwner = tournament.OwnerUserId == userId,
            categories = categories.Select(category =>
            {
                var people = participants.Where(item => item.CategoryId == category.Id).ToList();
                var fixtures = matches.Where(item => item.CategoryId == category.Id).ToList();
                var standings = category.Format == "robin"
                    ? TournamentLogic.Standings(people.Count, Played(fixtures, people)).Select(row =>
                    {
                        var person = people.First(item => item.Seed == row.Seed);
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
                    category.Id,
                    category.Name,
                    category.Format,
                    category.BestOf,
                    category.GroupCount,
                    category.QualifyCount,
                    category.SuperTiebreak,
                    category.Status,
                    category.ChampionName,
                    participants = people.Select(item => new
                    {
                        item.Id,
                        item.Name,
                        item.Seed,
                        item.IsOwner,
                        linked = item.LinkedUserId is not null,
                        tournamentOnly = item.OpponentId is null && !item.IsOwner,
                        item.Withdrawn,
                        item.WithdrawalMode
                    }),
                    matches = fixtures.Select(item => new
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
                        item.Walkover,
                        item.GameNumber,
                        item.ScheduledOn,
                        item.StartTime,
                        item.Court,
                        item.Phase,
                        canEdit = !item.Walkover && (tournament.OwnerUserId == userId || people.Any(person =>
                            (person.Id == item.ParticipantAId || person.Id == item.ParticipantBId) && person.LinkedUserId == userId))
                    }),
                    standings
                };
            })
        };
    }
}
