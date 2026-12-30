using System.Text.Json;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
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

        string? raw = null;
        if (tournament.PublicToken is null)
        {
            raw = Convert.ToHexString(System.Security.Cryptography.RandomNumberGenerator.GetBytes(12)).ToLowerInvariant();
            tournament.PublicToken = TokenHash.Sha256(raw);
        }
        else
        {
            tournament.PublicToken = null;
        }

        await db.SaveChangesAsync(cancellationToken);
        return Ok(new { token = raw });
    }

    [AllowAnonymous]
    [EnableRateLimiting("sensitive")]
    [HttpGet("api/public/tournaments/{token}")]
    public async Task<IActionResult> Public(string token, CancellationToken cancellationToken)
    {
        var hash = TokenHash.Sha256(token);
        var tournament = await db.Tournaments.FirstOrDefaultAsync(item => item.PublicToken == hash, cancellationToken);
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
    public async Task<IActionResult> Preview([FromBody] ImportFileRequest request, CancellationToken cancellationToken)
    {
        var userId = CurrentUser.GetId(User);
        var book = await BookFrom(request, userId, cancellationToken);
        return Ok(PreviewOf(book));
    }

    [Authorize]
    [HttpPost("api/tournaments/import")]
    public async Task<IActionResult> Confirm([FromBody] ImportFileRequest request, CancellationToken cancellationToken)
    {
        var userId = CurrentUser.GetId(User);
        if (userId is null)
        {
            return Unauthorized();
        }

        var book = await BookFrom(request, userId, cancellationToken);
        if (book.Categories.Count == 0)
        {
            return BadRequest(new { message = "A planilha não tem jogos para importar.", warnings = book.Warnings });
        }

        var tournament = new Tournament
        {
            OwnerUserId = userId.Value,
            Name = string.IsNullOrWhiteSpace(request.Name) ? "Etapa importada" : request.Name.Trim(),
            Format = book.Categories[0].Format,
            Sport = Sports.Tennis
        };
        db.Tournaments.Add(tournament);
        var order = 0;
        var gameNumber = 1;
        foreach (var plan in book.Categories)
        {
            var category = new TournamentCategory
            {
                TournamentId = tournament.Id,
                Name = plan.Name,
                Format = plan.Format,
                GroupCount = plan.GroupCount,
                QualifyCount = plan.QualifyCount,
                SuperTiebreak = plan.Games.Any(game => game.Score.Contains('[')),
                SortOrder = order++
            };
            db.TournamentCategories.Add(category);
            var people = new List<TournamentParticipant>();
            var seed = 0;
            foreach (var player in plan.Players)
            {
                var known = await db.TournamentPeople.FirstOrDefaultAsync(
                    item => item.UserId == userId && item.Name.ToLower() == player.Name.ToLower(),
                    cancellationToken);
                var folded = await db.TournamentPeople.Where(item => item.UserId == userId).ToListAsync(cancellationToken);
                known ??= folded.FirstOrDefault(item => StageSheets.Fold(item.Name) == StageSheets.Fold(player.Name));
                if (known is null)
                {
                    known = new TournamentPerson { UserId = userId.Value, Name = player.Name };
                    db.TournamentPeople.Add(known);
                }

                var participant = new TournamentParticipant
                {
                    TournamentId = tournament.Id,
                    CategoryId = category.Id,
                    PersonId = known.Id,
                    Name = known.Name,
                    Seed = seed++,
                    GroupIndex = player.Group
                };
                people.Add(participant);
                db.TournamentParticipants.Add(participant);
            }

            TournamentParticipant? Find(string name) => people.FirstOrDefault(item => StageSheets.Fold(item.Name) == StageSheets.Fold(name));
            var slot = 0;
            foreach (var game in plan.Games)
            {
                var a = Find(game.Player1);
                var b = Find(game.Player2);
                var winner = Find(game.Winner);
                int? number = int.TryParse(new string(game.GameNumber.Where(char.IsDigit).ToArray()), out var parsed) ? parsed : gameNumber;
                db.TournamentMatches.Add(new TournamentMatch
                {
                    TournamentId = tournament.Id,
                    CategoryId = category.Id,
                    Round = game.Phase == "knockout" ? 100 : 0,
                    Slot = slot++,
                    RoundLabel = string.IsNullOrWhiteSpace(game.Group) ? "Jogo" : game.Group,
                    ParticipantAId = a?.Id,
                    ParticipantBId = b?.Id,
                    WinnerParticipantId = winner?.Id,
                    Score = string.IsNullOrWhiteSpace(game.Score) ? null : game.Score,
                    Walkover = game.Walkover,
                    GameNumber = number,
                    ScheduledOn = game.Date,
                    StartTime = string.IsNullOrWhiteSpace(game.Time) ? null : game.Time,
                    Phase = game.Phase
                });
                gameNumber++;
            }
        }

        await db.SaveChangesAsync(cancellationToken);
        return Ok(new { tournament.Id, preview = PreviewOf(book) });
    }

    [Authorize]
    [HttpGet("api/tournaments/{id:guid}/export.xlsx")]
    public async Task<IActionResult> Export(Guid id, CancellationToken cancellationToken)
    {
        var userId = CurrentUser.GetId(User);
        var tournament = await db.Tournaments.FirstOrDefaultAsync(item => item.Id == id && item.OwnerUserId == userId, cancellationToken);
        if (tournament is null)
        {
            return NotFound();
        }

        var categories = await db.TournamentCategories.Where(item => item.TournamentId == id).OrderBy(item => item.SortOrder).ToListAsync(cancellationToken);
        var people = await db.TournamentParticipants.Where(item => item.TournamentId == id).ToListAsync(cancellationToken);
        var matches = await db.TournamentMatches.Where(item => item.TournamentId == id).OrderBy(item => item.GameNumber).ToListAsync(cancellationToken);
        var plans = categories.Select(category =>
        {
            var members = people.Where(item => item.CategoryId == category.Id).ToList();
            string NameOf(Guid? participantId) => members.FirstOrDefault(item => item.Id == participantId)?.Name ?? "";
            var games = matches.Where(item => item.CategoryId == category.Id).Select(item => new StageSheets.Game(
                category.Name,
                item.RoundLabel,
                item.GameNumber is int number ? $"JG{number}" : "",
                item.StartTime ?? "",
                NameOf(item.ParticipantAId),
                NameOf(item.ParticipantBId),
                item.Score ?? "",
                NameOf(item.WinnerParticipantId),
                item.Walkover ? "desistência" : "",
                item.ScheduledOn,
                item.Walkover,
                item.Phase)).ToList();
            var players = members.Select(item => new StageSheets.Player(item.Name, item.GroupIndex)).ToList();
            return new StageSheets.CategoryPlan(category.Name, category.Format, category.GroupCount, category.QualifyCount, players, games);
        }).ToList();
        var sheets = StageSheets.Export(new StageSheets.Book(tournament.Name, plans, []));
        var bytes = MatchExchange.ToWorkbook(sheets.Select(sheet => (sheet.Name, sheet.Rows)).ToList());
        return File(bytes, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "etapa.xlsx");
    }

    private async Task<object> Ranking(Guid circuitId, CancellationToken cancellationToken)
    {
        var circuit = await db.Circuits.FirstAsync(item => item.Id == circuitId, cancellationToken);
        var table = JsonSerializer.Deserialize<Dictionary<string, int>>(circuit.PointsJson) ?? [];
        var tournaments = await db.Tournaments.Where(item => item.CircuitId == circuitId).OrderBy(item => item.StageOrder).ToListAsync(cancellationToken);
        var rows = new Dictionary<string, Dictionary<string, (int Points, int Titles, int Finals, int[] ByStage)>>(StringComparer.OrdinalIgnoreCase);
        for (var stage = 0; stage < tournaments.Count; stage++)
        {
            var tournament = tournaments[stage];
            var categories = await db.TournamentCategories.Where(item => item.TournamentId == tournament.Id).ToListAsync(cancellationToken);
            var people = await db.TournamentParticipants.Where(item => item.TournamentId == tournament.Id).ToListAsync(cancellationToken);
            var matches = await db.TournamentMatches.Where(item => item.TournamentId == tournament.Id && !item.Voided).ToListAsync(cancellationToken);
            foreach (var category in categories)
            {
                if (!rows.TryGetValue(category.Name, out var ranking))
                {
                    ranking = new Dictionary<string, (int Points, int Titles, int Finals, int[] ByStage)>(StringComparer.OrdinalIgnoreCase);
                    rows[category.Name] = ranking;
                }

                foreach (var person in people.Where(item => item.CategoryId == category.Id))
                {
                    var losses = matches.Where(item =>
                        item.CategoryId == category.Id
                        && item.WinnerParticipantId is not null
                        && item.WinnerParticipantId != person.Id
                        && (item.ParticipantAId == person.Id || item.ParticipantBId == person.Id)).ToList();
                    var lost = losses.Where(item => item.Phase == "knockout").OrderByDescending(item => item.Round).FirstOrDefault() ?? losses.FirstOrDefault();
                    var champion = string.Equals(category.ChampionName, person.Name, StringComparison.OrdinalIgnoreCase);
                    var gaveWalkover = person.Withdrawn || matches.Any(item =>
                        item.CategoryId == category.Id
                        && item.Walkover
                        && item.WinnerParticipantId != person.Id
                        && (item.ParticipantAId == person.Id || item.ParticipantBId == person.Id));
                    var round = StageSheets.RoundReached(lost?.RoundLabel, champion, gaveWalkover && !champion);
                    var points = StageLogic.Points(round, table);
                    var key = person.Name;
                    if (!ranking.TryGetValue(key, out var current))
                    {
                        current = (0, 0, 0, new int[tournaments.Count]);
                    }

                    current.ByStage[stage] += points;
                    ranking[key] = (
                        current.Points + points,
                        current.Titles + (round == "Campeão" ? 1 : 0),
                        current.Finals + (round is "Campeão" or "Finalista" ? 1 : 0),
                        current.ByStage);
                }
            }
        }

        return new
        {
            circuit.Id,
            circuit.Name,
            etapas = tournaments.Select(item => new { item.Id, item.Name, item.StageOrder }),
            categories = rows.Select(category => new
            {
                name = category.Key,
                rows = category.Value
                    .Select(item => new { name = item.Key, points = item.Value.ByStage, total = item.Value.Points, titles = item.Value.Titles, finals = item.Value.Finals })
                    .OrderByDescending(item => item.total)
                    .ThenByDescending(item => item.titles)
                    .ThenByDescending(item => item.finals)
                    .ThenBy(item => item.name)
            })
        };
    }

    private async Task<StageSheets.Book> BookFrom(ImportFileRequest request, Guid? userId, CancellationToken cancellationToken)
    {
        byte[] bytes;
        try
        {
            bytes = Convert.FromBase64String(request.Base64 ?? "");
        }
        catch (FormatException)
        {
            return new StageSheets.Book(request.Name ?? "", [], ["Arquivo inválido."]);
        }

        if (bytes.Length > 5_000_000)
        {
            return new StageSheets.Book(request.Name ?? "", [], ["O arquivo passa de 5 MB."]);
        }

        var known = userId is null
            ? new List<string>()
            : await db.TournamentPeople.Where(item => item.UserId == userId).Select(item => item.Name).ToListAsync(cancellationToken);
        try
        {
            var sheets = MatchExchange.ReadWorkbook(bytes).Select(item => new StageSheets.Sheet(item.Name, item.Rows)).ToList();
            return StageSheets.Parse(sheets, known);
        }
        catch (Exception)
        {
            return new StageSheets.Book(request.Name ?? "", [], ["Não foi possível ler a planilha."]);
        }
    }

    private static object PreviewOf(StageSheets.Book book) => new
    {
        categories = book.Categories.Count,
        players = book.Categories.SelectMany(item => item.Players).Select(item => StageSheets.Fold(item.Name)).Distinct().Count(),
        matches = book.Categories.Sum(item => item.Games.Count),
        withdrawals = book.Categories.Sum(item => item.Games.Count(game => game.Walkover)),
        groups = book.Categories.Sum(item => item.Players.Count(player => player.Group is not null)),
        warnings = book.Warnings,
        names = book.Categories.Select(item => item.Name)
    };

    private static bool SharesPlayer(TournamentMatch left, TournamentMatch right) =>
        left.ParticipantAId is Guid a && (a == right.ParticipantAId || a == right.ParticipantBId)
        || left.ParticipantBId is Guid b && (b == right.ParticipantAId || b == right.ParticipantBId);

    public sealed record SuggestRequest(DateOnly? Start, int Courts, IReadOnlyList<string>? Slots);
    public sealed record CircuitRequest(string Name, IReadOnlyList<Guid>? TournamentIds);
    public sealed record ImportFileRequest(string? Name, string? FileName, string? Base64);
}
