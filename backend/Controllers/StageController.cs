using System.Text.Json;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using ScoreHistory.Api.Auth;
using ScoreHistory.Api.Data;
using ScoreHistory.Api.Models;
using ScoreHistory.Api.Services;

namespace ScoreHistory.Api.Controllers;

[ApiController]
public sealed class StageController(AppDbContext db) : ControllerBase
{
    [Authorize]
    [HttpPost("api/tournaments/{id:guid}/public")]
    public async Task<IActionResult> TogglePublic(Guid id, CancellationToken cancellationToken)
    {
        var userId = CurrentUser.GetId(User);
        var tournament = await db.Tournaments.FirstOrDefaultAsync(item => item.Id == id && item.OwnerUserId == userId, cancellationToken);
        if (tournament is null)
        {
            return NotFound();
        }

        tournament.PublicToken = tournament.PublicToken is null
            ? Convert.ToHexString(System.Security.Cryptography.RandomNumberGenerator.GetBytes(12)).ToLowerInvariant()
            : null;
        await db.SaveChangesAsync(cancellationToken);
        return Ok(new { token = tournament.PublicToken });
    }

    [AllowAnonymous]
    [HttpGet("api/public/tournaments/{token}")]
    public async Task<IActionResult> Public(string token, CancellationToken cancellationToken)
    {
        var tournament = await db.Tournaments.FirstOrDefaultAsync(item => item.PublicToken == token, cancellationToken);
        if (tournament is null)
        {
            return NotFound(new { message = "Link público indisponível." });
        }

        var categories = await db.TournamentCategories.Where(item => item.TournamentId == tournament.Id).OrderBy(item => item.SortOrder).ToListAsync(cancellationToken);
        var players = await db.TournamentParticipants.Where(item => item.TournamentId == tournament.Id).ToListAsync(cancellationToken);
        var matches = await db.TournamentMatches.Where(item => item.TournamentId == tournament.Id).OrderBy(item => item.GameNumber).ToListAsync(cancellationToken);
        return Ok(new
        {
            tournament.Name,
            categories = categories.Select(category => new
            {
                category.Name,
                category.ChampionName,
                category.Format,
                players = players.Where(item => item.CategoryId == category.Id).Select(item => item.Name),
                matches = matches.Where(item => item.CategoryId == category.Id).Select(item => new
                {
                    item.GameNumber,
                    item.RoundLabel,
                    item.Score,
                    item.Walkover,
                    item.ScheduledOn,
                    item.StartTime,
                    item.Court,
                    a = players.FirstOrDefault(player => player.Id == item.ParticipantAId)?.Name,
                    b = players.FirstOrDefault(player => player.Id == item.ParticipantBId)?.Name
                })
            })
        });
    }

    [Authorize]
    [HttpPost("api/tournaments/{id:guid}/schedule/suggest")]
    public async Task<IActionResult> Suggest(Guid id, [FromBody] SuggestRequest request, CancellationToken cancellationToken)
    {
        var userId = CurrentUser.GetId(User);
        var tournament = await db.Tournaments.FirstOrDefaultAsync(item => item.Id == id && item.OwnerUserId == userId, cancellationToken);
        if (tournament is null)
        {
            return NotFound();
        }

        var matches = await db.TournamentMatches.Where(item => item.TournamentId == id && item.Score == null && !item.Bye).OrderBy(item => item.Round).ThenBy(item => item.Slot).ToListAsync(cancellationToken);
        var number = await db.TournamentMatches.Where(item => item.TournamentId == id && item.GameNumber != null).Select(item => item.GameNumber!.Value).ToListAsync(cancellationToken);
        var next = number.Count == 0 ? 1 : number.Max() + 1;
        foreach (var match in matches.Where(item => item.GameNumber == null))
        {
            match.GameNumber = next++;
        }

        var busy = matches.Select(match => matches
            .Select((other, index) => (other, index))
            .Where(pair => pair.other.Id != match.Id && SharesPlayer(pair.other, match))
            .Select(pair => pair.index)
            .ToHashSet()).ToList();
        var slotList = request.Slots ?? [];
        var plan = StageLogic.Suggest(matches.Count, request.Courts, slotList.Count == 0 ? 4 : slotList.Count, busy);
        var start = request.Start ?? DateOnly.FromDateTime(DateTime.UtcNow);
        var slots = slotList.Count == 0 ? new[] { "16:00", "18:00", "19:00", "20:00" } : slotList.ToArray();
        foreach (var item in plan)
        {
            var match = matches[item.Match];
            match.ScheduledOn = start.AddDays(item.Slot / slots.Length);
            match.StartTime = slots[item.Slot % slots.Length];
            match.Court = item.Court;
        }

        await db.SaveChangesAsync(cancellationToken);
        return Ok(new { scheduled = plan.Count });
    }

    [Authorize]
    [HttpPost("api/circuits")]
    public async Task<IActionResult> CreateCircuit([FromBody] CircuitRequest request, CancellationToken cancellationToken)
    {
        var userId = CurrentUser.GetId(User);
        if (userId is null || string.IsNullOrWhiteSpace(request.Name))
        {
            return BadRequest(new { message = "Informe o nome do circuito." });
        }

        var circuit = new Circuit { UserId = userId.Value, Name = request.Name.Trim() };
        db.Circuits.Add(circuit);
        var order = 1;
        foreach (var tournamentId in request.TournamentIds ?? [])
        {
            var tournament = await db.Tournaments.FirstOrDefaultAsync(item => item.Id == tournamentId && item.OwnerUserId == userId, cancellationToken);
            if (tournament is null)
            {
                continue;
            }

            tournament.CircuitId = circuit.Id;
            tournament.StageOrder = order++;
        }

        await db.SaveChangesAsync(cancellationToken);
        return Ok(await Ranking(circuit.Id, cancellationToken));
    }

    [Authorize]
    [HttpGet("api/circuits/{id:guid}")]
    public async Task<IActionResult> GetCircuit(Guid id, CancellationToken cancellationToken)
    {
        var userId = CurrentUser.GetId(User);
        var circuit = await db.Circuits.FirstOrDefaultAsync(item => item.Id == id && item.UserId == userId, cancellationToken);
        if (circuit is null)
        {
            return NotFound();
        }

        return Ok(await Ranking(circuit.Id, cancellationToken));
    }

    [Authorize]
    [HttpPost("api/tournaments/import-preview")]
    public IActionResult Preview([FromBody] ImportRequest request)
    {
        var rows = StageLogic.ParseSchedule(request.Rows ?? []);
        var date = StageLogic.SheetDate(request.SheetName ?? "");
        return Ok(new
        {
            rows = rows.Count,
            categories = rows.Select(row => row.Category).Distinct().Count(),
            withdrawals = rows.Count(row => row.Note.Contains("desist", StringComparison.OrdinalIgnoreCase)),
            date,
            warnings = rows.Count == 0 ? new[] { "Não encontrei jogos. Use as colunas categoria, jogador1 e jogador2." } : Array.Empty<string>()
        });
    }

    private async Task<object> Ranking(Guid circuitId, CancellationToken cancellationToken)
    {
        var circuit = await db.Circuits.FirstAsync(item => item.Id == circuitId, cancellationToken);
        var table = JsonSerializer.Deserialize<Dictionary<string, int>>(circuit.PointsJson) ?? [];
        var tournaments = await db.Tournaments.Where(item => item.CircuitId == circuitId).OrderBy(item => item.StageOrder).ToListAsync(cancellationToken);
        var points = new Dictionary<string, int>(StringComparer.OrdinalIgnoreCase);
        foreach (var tournament in tournaments)
        {
            var categories = await db.TournamentCategories.Where(item => item.TournamentId == tournament.Id).ToListAsync(cancellationToken);
            foreach (var category in categories)
            {
                if (!string.IsNullOrWhiteSpace(category.ChampionName))
                {
                    var key = category.Name + "|" + category.ChampionName;
                    points[key] = points.GetValueOrDefault(key) + StageLogic.Points("Campeão", table);
                }
            }
        }

        return new
        {
            circuit.Id,
            circuit.Name,
            etapas = tournaments.Select(item => new { item.Id, item.Name, item.StageOrder }),
            ranking = points.Select(item => new { key = item.Key, points = item.Value }).OrderByDescending(item => item.points)
        };
    }

    private static bool SharesPlayer(TournamentMatch left, TournamentMatch right) =>
        left.ParticipantAId is Guid a && (a == right.ParticipantAId || a == right.ParticipantBId)
        || left.ParticipantBId is Guid b && (b == right.ParticipantAId || b == right.ParticipantBId);

    public sealed record SuggestRequest(DateOnly? Start, int Courts, IReadOnlyList<string>? Slots);
    public sealed record CircuitRequest(string Name, IReadOnlyList<Guid>? TournamentIds);
    public sealed record ImportRequest(string? SheetName, IReadOnlyList<string[]>? Rows);
}
