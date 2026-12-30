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
[Route("api/tournaments/{id:guid}")]
public sealed class TournamentEditController(AppDbContext db) : ControllerBase
{
    public sealed record InfoRequest(string Name, string? Sport, string? Surface, DateOnly? StartsOn, DateOnly? EndsOn, int? BestOf);
    public sealed record CategoryRequest(string Name, string Format, int? BestOf);
    public sealed record AddParticipantRequest(Guid? OpponentId, Guid? PersonId, string? GuestName, bool IncludeSelf, bool Reshuffle);
    public sealed record SeedsRequest(IReadOnlyList<Guid> Ids);
    public sealed record WithdrawRequest(string Mode);

    [HttpPut]
    public async Task<IActionResult> Update(Guid id, [FromBody] InfoRequest request, CancellationToken cancellationToken)
    {
        var tournament = await Owned(id, cancellationToken);
        if (tournament is null)
        {
            return NotFound(new { message = "Torneio não encontrado." });
        }

        if (string.IsNullOrWhiteSpace(request.Name))
        {
            return BadRequest(new { message = "Informe o nome do torneio." });
        }

        tournament.Name = request.Name.Trim();
        tournament.Sport = string.IsNullOrWhiteSpace(request.Sport) ? null : request.Sport;
        tournament.Surface = string.IsNullOrWhiteSpace(request.Surface) ? null : request.Surface;
        tournament.StartsOn = request.StartsOn;
        tournament.EndsOn = request.EndsOn;
        if (request.BestOf is 1 or 3 or 5 or null)
        {
            tournament.BestOf = request.BestOf;
            var categories = await db.TournamentCategories.Where(item => item.TournamentId == id).ToListAsync(cancellationToken);
            foreach (var category in categories)
            {
                var matches = await CategoryMatches(id, category.Id, cancellationToken);
                if (!Started(matches))
                {
                    category.BestOf = request.BestOf;
                }
            }
        }

        await db.SaveChangesAsync(cancellationToken);
        return Ok(new { ok = true });
    }

    [HttpPost("categories")]
    public async Task<IActionResult> AddCategory(Guid id, [FromBody] CategoryRequest request, CancellationToken cancellationToken)
    {
        var tournament = await Owned(id, cancellationToken);
        if (tournament is null || request.Format is not ("single" or "robin" or "groups") || string.IsNullOrWhiteSpace(request.Name))
        {
            return BadRequest(new { message = "Categoria inválida." });
        }

        var order = await db.TournamentCategories.Where(item => item.TournamentId == id).CountAsync(cancellationToken);
        db.TournamentCategories.Add(new TournamentCategory
        {
            TournamentId = id,
            Name = request.Name.Trim(),
            Format = request.Format,
            BestOf = request.BestOf is 1 or 3 or 5 ? request.BestOf : null,
            SortOrder = order
        });
        await db.SaveChangesAsync(cancellationToken);
        return Ok(new { ok = true });
    }

    [HttpPut("categories/{categoryId:guid}")]
    public async Task<IActionResult> UpdateCategory(Guid id, Guid categoryId, [FromBody] CategoryRequest request, CancellationToken cancellationToken)
    {
        if (await Owned(id, cancellationToken) is null)
        {
            return NotFound(new { message = "Torneio não encontrado." });
        }

        var category = await db.TournamentCategories.FirstOrDefaultAsync(item => item.Id == categoryId && item.TournamentId == id, cancellationToken);
        if (category is null || string.IsNullOrWhiteSpace(request.Name))
        {
            return BadRequest(new { message = "Categoria inválida." });
        }

        var matches = await CategoryMatches(id, categoryId, cancellationToken);
        if (request.Format != category.Format && Started(matches))
        {
            return BadRequest(new { message = "O formato só muda enquanto nenhum jogo foi disputado." });
        }

        category.Name = request.Name.Trim();
        category.BestOf = request.BestOf is 1 or 3 or 5 ? request.BestOf : category.BestOf;
        if (request.Format is "single" or "robin" or "groups" && request.Format != category.Format)
        {
            category.Format = request.Format;
            await Regenerate(id, category, cancellationToken);
        }

        await db.SaveChangesAsync(cancellationToken);
        return Ok(new { ok = true });
    }

    [HttpDelete("categories/{categoryId:guid}")]
    public async Task<IActionResult> DeleteCategory(Guid id, Guid categoryId, CancellationToken cancellationToken)
    {
        if (await Owned(id, cancellationToken) is null)
        {
            return NotFound(new { message = "Torneio não encontrado." });
        }

        var matches = await CategoryMatches(id, categoryId, cancellationToken);
        if (Started(matches))
        {
            return BadRequest(new { message = "Não dá para excluir uma categoria que já tem jogo disputado." });
        }

        var category = await db.TournamentCategories.FirstOrDefaultAsync(item => item.Id == categoryId && item.TournamentId == id, cancellationToken);
        if (category is null)
        {
            return NotFound(new { message = "Categoria não encontrada." });
        }

        db.TournamentMatches.RemoveRange(matches);
        var players = await db.TournamentParticipants.Where(item => item.CategoryId == categoryId).ToListAsync(cancellationToken);
        db.TournamentParticipants.RemoveRange(players);
        db.TournamentCategories.Remove(category);
        await db.SaveChangesAsync(cancellationToken);
        return NoContent();
    }

    [HttpPost("categories/{categoryId:guid}/participants")]
    public async Task<IActionResult> AddParticipant(Guid id, Guid categoryId, [FromBody] AddParticipantRequest request, CancellationToken cancellationToken)
    {
        var tournament = await Owned(id, cancellationToken);
        var category = tournament is null ? null : await db.TournamentCategories.FirstOrDefaultAsync(item => item.Id == categoryId && item.TournamentId == id, cancellationToken);
        if (tournament is null || category is null)
        {
            return NotFound(new { message = "Categoria não encontrada." });
        }

        var userId = CurrentUser.GetId(User)!.Value;
        var me = await db.Users.FirstAsync(item => item.Id == userId, cancellationToken);
        var participant = await MakeParticipant(tournament, category, userId, me, request, cancellationToken);
        if (participant is null)
        {
            return BadRequest(new { message = "Informe quem entra na categoria." });
        }

        var players = await db.TournamentParticipants.Where(item => item.CategoryId == categoryId).ToListAsync(cancellationToken);
        var matches = await CategoryMatches(id, categoryId, cancellationToken);
        if (!Started(matches))
        {
            if (request.Reshuffle)
            {
                players.Add(participant);
                players = players.OrderBy(_ => Random.Shared.Next()).ToList();
            }
            else
            {
                participant.Seed = players.Count == 0 ? 0 : players.Max(item => item.Seed) + 1;
                players.Add(participant);
                players = players.OrderBy(item => item.Seed).ToList();
            }

            for (var i = 0; i < players.Count; i++)
            {
                players[i].Seed = i;
            }

            db.TournamentParticipants.Add(participant);
            await Regenerate(id, category, cancellationToken, players);
            await db.SaveChangesAsync(cancellationToken);
            return Ok(new { ok = true });
        }

        if (category.Format == "robin")
        {
            participant.Seed = players.Count;
            db.TournamentParticipants.Add(participant);
            var round = matches.Count == 0 ? 0 : matches.Max(item => item.Round) + 1;
            var slot = 0;
            foreach (var other in players.Where(item => !item.Withdrawn))
            {
                db.TournamentMatches.Add(new TournamentMatch
                {
                    TournamentId = id,
                    CategoryId = categoryId,
                    Round = round,
                    Slot = slot++,
                    RoundLabel = $"Rodada {round + 1}",
                    ParticipantAId = other.Id,
                    ParticipantBId = participant.Id
                });
            }

            await db.SaveChangesAsync(cancellationToken);
            return Ok(new { ok = true });
        }

        var open = matches.FirstOrDefault(item => item.Round == 0 && item.Bye && item.Score == null && !DownstreamPlayed(matches, item));
        if (open is null || open.ParticipantAId is null)
        {
            return BadRequest(new { message = "Não há vaga de bye em aberto. O jogador só entra se existir um bye da primeira rodada ainda sem jogo seguinte disputado." });
        }

        participant.Seed = players.Count;
        db.TournamentParticipants.Add(participant);
        await db.SaveChangesAsync(cancellationToken);
        open.ParticipantBId = participant.Id;
        open.Bye = false;
        open.WinnerParticipantId = null;
        var next = matches.FirstOrDefault(item => item.Round == 1 && item.Slot == open.Slot / 2);
        if (next is not null && next.Score == null)
        {
            if (open.Slot % 2 == 0)
            {
                next.ParticipantAId = null;
            }
            else
            {
                next.ParticipantBId = null;
            }
        }

        await db.SaveChangesAsync(cancellationToken);
        return Ok(new { ok = true });
    }

    [HttpDelete("participants/{participantId:guid}")]
    public async Task<IActionResult> Remove(Guid id, Guid participantId, CancellationToken cancellationToken)
    {
        if (await Owned(id, cancellationToken) is null)
        {
            return NotFound(new { message = "Torneio não encontrado." });
        }

        var participant = await db.TournamentParticipants.FirstOrDefaultAsync(item => item.Id == participantId && item.TournamentId == id, cancellationToken);
        if (participant?.CategoryId is not Guid categoryId)
        {
            return NotFound(new { message = "Participante não encontrado." });
        }

        var matches = await CategoryMatches(id, categoryId, cancellationToken);
        if (Started(matches))
        {
            return BadRequest(new { message = "Depois do início use Desistência, não remoção." });
        }

        db.TournamentParticipants.Remove(participant);
        var category = await db.TournamentCategories.FirstOrDefaultAsync(item => item.Id == categoryId && item.TournamentId == id, cancellationToken);
        if (category is null)
        {
            return NotFound(new { message = "Categoria não encontrada." });
        }

        var players = await db.TournamentParticipants.Where(item => item.CategoryId == categoryId && item.Id != participantId).OrderBy(item => item.Seed).ToListAsync(cancellationToken);
        for (var i = 0; i < players.Count; i++)
        {
            players[i].Seed = i;
        }

        await Regenerate(id, category, cancellationToken, players);
        await db.SaveChangesAsync(cancellationToken);
        return NoContent();
    }

    [HttpPost("categories/{categoryId:guid}/seeds")]
    public async Task<IActionResult> Seeds(Guid id, Guid categoryId, [FromBody] SeedsRequest request, CancellationToken cancellationToken)
    {
        if (await Owned(id, cancellationToken) is null)
        {
            return NotFound(new { message = "Torneio não encontrado." });
        }

        var category = await db.TournamentCategories.FirstOrDefaultAsync(item => item.Id == categoryId && item.TournamentId == id, cancellationToken);
        if (category is null)
        {
            return NotFound(new { message = "Categoria não encontrada." });
        }

        var matches = await CategoryMatches(id, categoryId, cancellationToken);
        if (Started(matches))
        {
            return BadRequest(new { message = "A ordem só muda antes do primeiro jogo." });
        }

        var players = await db.TournamentParticipants.Where(item => item.CategoryId == categoryId).ToListAsync(cancellationToken);
        for (var i = 0; i < request.Ids.Count; i++)
        {
            var player = players.FirstOrDefault(item => item.Id == request.Ids[i]);
            if (player is not null)
            {
                player.Seed = i;
            }
        }

        await Regenerate(id, category, cancellationToken, players.OrderBy(item => item.Seed).ToList());
        await db.SaveChangesAsync(cancellationToken);
        return Ok(new { ok = true });
    }

    [HttpPost("participants/{participantId:guid}/withdraw")]
    public async Task<IActionResult> Withdraw(Guid id, Guid participantId, [FromBody] WithdrawRequest request, CancellationToken cancellationToken)
    {
        if (await Owned(id, cancellationToken) is null)
        {
            return NotFound(new { message = "Torneio não encontrado." });
        }

        var participant = await db.TournamentParticipants.FirstOrDefaultAsync(item => item.Id == participantId && item.TournamentId == id, cancellationToken);
        if (participant?.CategoryId is not Guid categoryId)
        {
            return NotFound(new { message = "Participante não encontrado." });
        }

        var mode = request.Mode is "annul" or "walkover" ? request.Mode : null;
        if (mode is null)
        {
            return BadRequest(new { message = "Escolha W.O. nos jogos restantes ou anular todos os jogos." });
        }

        participant.Withdrawn = true;
        participant.WithdrawalMode = mode;
        var matches = await CategoryMatches(id, categoryId, cancellationToken);
        if (mode == "annul")
        {
            foreach (var match in matches.Where(item => item.ParticipantAId == participant.Id || item.ParticipantBId == participant.Id))
            {
                match.Voided = true;
            }
        }
        else
        {
            var withdrawn = (await db.TournamentParticipants.Where(item => item.CategoryId == categoryId && item.Withdrawn).Select(item => item.Id).ToListAsync(cancellationToken)).ToHashSet();
            withdrawn.Add(participant.Id);
            ApplyWalkovers(matches, withdrawn);
        }

        await db.SaveChangesAsync(cancellationToken);
        return Ok(new { ok = true });
    }

    private async Task<Tournament?> Owned(Guid id, CancellationToken cancellationToken)
    {
        var userId = CurrentUser.GetId(User);
        return await db.Tournaments.FirstOrDefaultAsync(item => item.Id == id && item.OwnerUserId == userId, cancellationToken);
    }

    private Task<List<TournamentMatch>> CategoryMatches(Guid tournamentId, Guid categoryId, CancellationToken cancellationToken) =>
        db.TournamentMatches.Where(item => item.TournamentId == tournamentId && item.CategoryId == categoryId).ToListAsync(cancellationToken);

    private static bool Started(IEnumerable<TournamentMatch> matches) =>
        matches.Any(item => item.Score is not null || (item.WinnerParticipantId is not null && !item.Bye));

    private static bool DownstreamPlayed(List<TournamentMatch> matches, TournamentMatch match)
    {
        var next = matches.FirstOrDefault(item => item.Round == match.Round + 1 && item.Slot == match.Slot / 2);
        return next?.Score is not null;
    }

    private async Task Regenerate(Guid tournamentId, TournamentCategory category, CancellationToken cancellationToken, List<TournamentParticipant>? players = null)
    {
        var existing = await CategoryMatches(tournamentId, category.Id, cancellationToken);
        db.TournamentMatches.RemoveRange(existing);
        players ??= await db.TournamentParticipants.Where(item => item.CategoryId == category.Id && !item.Withdrawn).OrderBy(item => item.Seed).ToListAsync(cancellationToken);
        if (players.Count < 2)
        {
            return;
        }

        var generated = category.Format == "single"
            ? TournamentLogic.SingleElimination(players.Count)
            : TournamentLogic.RoundRobin(players.Count);
        foreach (var item in generated)
        {
            var a = item.SeedA is int seedA ? players[seedA].Id : (Guid?)null;
            var b = item.SeedB is int seedB ? players[seedB].Id : (Guid?)null;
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
                Bye = item.Bye
            });
        }
    }

    private async Task<TournamentParticipant?> MakeParticipant(Tournament tournament, TournamentCategory category, Guid userId, User me, AddParticipantRequest request, CancellationToken cancellationToken)
    {
        if (request.IncludeSelf)
        {
            return new TournamentParticipant
            {
                TournamentId = tournament.Id,
                CategoryId = category.Id,
                Name = string.IsNullOrWhiteSpace(me.Name) ? "Eu" : me.Name,
                IsOwner = true,
                LinkedUserId = userId
            };
        }

        if (request.OpponentId is Guid opponentId)
        {
            var opponent = await db.Opponents.FirstOrDefaultAsync(item => item.Id == opponentId && item.UserId == userId, cancellationToken);
            if (opponent is null)
            {
                return null;
            }

            return new TournamentParticipant
            {
                TournamentId = tournament.Id,
                CategoryId = category.Id,
                Name = opponent.Name,
                OpponentId = opponent.Id,
                LinkedUserId = opponent.LinkedUserId
            };
        }

        if (request.PersonId is Guid personId)
        {
            var person = await db.TournamentPeople.FirstOrDefaultAsync(item => item.Id == personId && item.UserId == userId, cancellationToken);
            if (person is null)
            {
                return null;
            }

            return new TournamentParticipant
            {
                TournamentId = tournament.Id,
                CategoryId = category.Id,
                PersonId = person.Id,
                Name = person.Name
            };
        }

        var name = request.GuestName?.Trim();
        if (string.IsNullOrWhiteSpace(name))
        {
            return null;
        }

        var saved = await db.TournamentPeople.FirstOrDefaultAsync(item => item.UserId == userId && item.Name.ToLower() == name.ToLower(), cancellationToken);
        if (saved is null)
        {
            saved = new TournamentPerson { UserId = userId, Name = name };
            db.TournamentPeople.Add(saved);
            await db.SaveChangesAsync(cancellationToken);
        }

        return new TournamentParticipant
        {
            TournamentId = tournament.Id,
            CategoryId = category.Id,
            PersonId = saved.Id,
            Name = saved.Name
        };
    }

    private static void ApplyWalkovers(List<TournamentMatch> matches, HashSet<Guid> withdrawn)
    {
        var changed = true;
        while (changed)
        {
            changed = false;
            foreach (var match in matches.Where(item => !item.Voided && item.Score == null && item.ParticipantAId is not null && item.ParticipantBId is not null))
            {
                var left = withdrawn.Contains(match.ParticipantAId!.Value);
                var right = withdrawn.Contains(match.ParticipantBId!.Value);
                if (left == right)
                {
                    continue;
                }

                var winner = left ? match.ParticipantBId!.Value : match.ParticipantAId!.Value;
                match.WinnerParticipantId = winner;
                match.Score = "W.O.";
                match.Walkover = true;
                match.Bye = false;
                var next = matches.FirstOrDefault(item => item.Round == match.Round + 1 && item.Slot == match.Slot / 2);
                if (next is not null && next.Score == null)
                {
                    if (match.Slot % 2 == 0)
                    {
                        next.ParticipantAId = winner;
                    }
                    else
                    {
                        next.ParticipantBId = winner;
                    }
                }

                changed = true;
            }
        }
    }
}
