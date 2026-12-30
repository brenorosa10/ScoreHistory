using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using ScoreHistory.Api.Auth;
using ScoreHistory.Api.Data;
using ScoreHistory.Api.Models;
using ScoreHistory.Api.Paging;
using ScoreHistory.Api.Services;

namespace ScoreHistory.Api.Controllers;

[ApiController]
[Authorize]
[Route("api/matches")]
public sealed class MatchesController(AppDbContext db) : ControllerBase
{
    private static readonly HashSet<string> CourtTypes =
    [
        "Saibro",
        "Rápida",
        "Grama"
    ];

    public sealed record MatchRequest(
        Guid OpponentId,
        string Score,
        bool? Won,
        string? CourtType,
        DateTime? PlayedAt,
        string? Notes,
        string? Strengths,
        string? Weaknesses,
        string? OpponentStrengths,
        string? OpponentWeaknesses,
        string? Sport,
        string? PartnerName,
        Guid? PartnerId,
        string? SecondOpponentName,
        Guid? SecondOpponentId,
        Guid? RacketId,
        Guid? ClientRequestId,
        int? DurationMinutes,
        decimal? DistanceKm,
        int? Calories,
        int? AvgHeartRate,
        string? MatchType = "singles",
        string? Surface = null,
        bool SurfaceSpecified = false);

    public sealed record MatchResponse(
        Guid Id,
        Guid OpponentId,
        string OpponentName,
        string OpponentHandedness,
        string? OpponentClass,
        DateTime PlayedAt,
        string Score,
        bool? Won,
        string CourtType,
        string? Notes,
        string? Strengths,
        string? Weaknesses,
        string? OpponentStrengths,
        string? OpponentWeaknesses,
        string Sport,
        string? PartnerName,
        Guid? PartnerId,
        string? SecondOpponentName,
        Guid? SecondOpponentId,
        Guid? RacketId,
        string? RacketName,
        IReadOnlyList<string> OpponentSports,
        string? Surface,
        int? DurationMinutes,
        decimal? DistanceKm,
        int? Calories,
        int? AvgHeartRate,
        string? ConfirmationStatus,
        string? ConfirmationNote,
        Guid? LinkedMatchId,
        string? TournamentName,
        bool CanConfirm,
        string MatchType);

    public sealed record RestoreMatchesRequest(IReadOnlyList<MatchResponse> Matches);

    [HttpGet]
    public async Task<ActionResult<PagedResult<MatchResponse>>> List(
        [FromQuery] int page = 1,
        [FromQuery] int pageSize = PageQuery.DefaultPageSize,
        [FromQuery] string? filter = null,
        [FromQuery] Guid? opponentId = null,
        [FromQuery] string? sport = null,
        CancellationToken cancellationToken = default)
    {
        var userId = CurrentUser.GetId(User);
        if (userId is null)
        {
            return Unauthorized();
        }

        var (resolvedPage, resolvedPageSize) = PageQuery.Normalize(page, pageSize);
        var query = MatchQuery().Where(match => match.UserId == userId);

        if (opponentId is not null)
        {
            query = query.Where(match => match.OpponentId == opponentId);
        }

        var sportFilter = Sports.Normalize(sport);
        if (!string.IsNullOrWhiteSpace(sport) && sportFilter is null)
        {
            return BadRequest(new { message = "Esporte inválido." });
        }

        if (sportFilter is not null)
        {
            query = query.Where(match => match.Sport == sportFilter);
        }

        if (string.Equals(filter, "wins", StringComparison.OrdinalIgnoreCase))
        {
            query = query.Where(match => match.Won == true);
        }
        else if (string.Equals(filter, "losses", StringComparison.OrdinalIgnoreCase))
        {
            query = query.Where(match => match.Won == false);
        }
        else if (string.Equals(filter, "draws", StringComparison.OrdinalIgnoreCase))
        {
            query = query.Where(match => match.Won == null);
        }

        query = query.OrderByDescending(match => match.PlayedAt);
        var totalCount = await query.CountAsync(cancellationToken);
        var matches = await query
            .Skip((resolvedPage - 1) * resolvedPageSize)
            .Take(resolvedPageSize)
            .ToListAsync(cancellationToken);

        return Ok(new PagedResult<MatchResponse>(
            matches.Select(ToResponse).ToList(),
            resolvedPage,
            resolvedPageSize,
            totalCount));
    }

    [HttpGet("{id:guid}")]
    public async Task<ActionResult<MatchResponse>> Get(Guid id, CancellationToken cancellationToken)
    {
        var userId = CurrentUser.GetId(User);
        if (userId is null)
        {
            return Unauthorized();
        }

        var match = await MatchQuery()
            .FirstOrDefaultAsync(item => item.Id == id && item.UserId == userId, cancellationToken);
        if (match is null)
        {
            return NotFound(new { message = "Partida não encontrada." });
        }

        return Ok(ToResponse(match));
    }

    [HttpPost]
    public async Task<ActionResult<MatchResponse>> Create(
        [FromBody] MatchRequest request,
        CancellationToken cancellationToken)
    {
        var userId = CurrentUser.GetId(User);
        if (userId is null)
        {
            return Unauthorized();
        }

        if (request.ClientRequestId is Guid clientRequestId)
        {
            var existing = await MatchQuery().FirstOrDefaultAsync(
                    item => item.UserId == userId && item.ClientRequestId == clientRequestId,
                    cancellationToken);
            if (existing is not null)
            {
                return Ok(ToResponse(existing));
            }
        }

        var prepared = await PrepareAsync(userId.Value, request, cancellationToken);
        if (prepared.Error is not null)
        {
            return BadRequest(new { message = prepared.Error });
        }

        var effortError = MatchEffort.Validate(request.DurationMinutes, request.DistanceKm, request.Calories, request.AvgHeartRate);
        if (effortError is not null)
        {
            return BadRequest(new { message = effortError });
        }

        var opponent = prepared.Opponent!;
        var match = new Match
        {
            UserId = userId.Value,
            ClientRequestId = request.ClientRequestId,
            OpponentId = opponent.Id,
            Opponent = opponent,
            Score = request.Score.Trim(),
            Won = request.Won,
            CourtType = prepared.CourtType!,
            Sport = prepared.Sport!,
            RacketId = prepared.RacketId,
            Surface = prepared.Surface,
            PlayedAt = request.PlayedAt?.ToUniversalTime() ?? DateTime.UtcNow,
            Notes = TrimToNull(request.Notes),
            Strengths = TrimToNull(request.Strengths),
            Weaknesses = TrimToNull(request.Weaknesses),
            OpponentStrengths = TrimToNull(request.OpponentStrengths),
            OpponentWeaknesses = TrimToNull(request.OpponentWeaknesses),
            DurationMinutes = request.DurationMinutes,
            DistanceKm = request.DistanceKm,
            Calories = request.Calories,
            AvgHeartRate = request.AvgHeartRate,
            MatchType = request.MatchType == "doubles" ? "doubles" : "singles",
            PartnerName = request.MatchType == "doubles" ? prepared.PartnerName : null,
            PartnerId = request.MatchType == "doubles" ? prepared.PartnerId : null,
            SecondOpponentName = request.MatchType == "doubles" ? prepared.SecondOpponentName : null,
            SecondOpponentId = request.MatchType == "doubles" ? prepared.SecondOpponentId : null
        };

        db.Matches.Add(match);
        try
        {
            await db.SaveChangesAsync(cancellationToken);
        }
        catch (DbUpdateException) when (request.ClientRequestId is Guid racedId)
        {
            db.Entry(match).State = EntityState.Detached;
            var raced = await MatchQuery().FirstOrDefaultAsync(
                item => item.UserId == userId && item.ClientRequestId == racedId,
                cancellationToken);
            if (raced is null)
            {
                throw;
            }

            return Ok(ToResponse(raced));
        }

        await MatchLinks.MirrorNewMatchAsync(db, match, confirmed: false, cancellationToken);
        var created = await MatchQuery().FirstAsync(item => item.Id == match.Id, cancellationToken);
        return Created($"/api/matches/{match.Id}", ToResponse(created));
    }

    [HttpPut("{id:guid}")]
    public async Task<ActionResult<MatchResponse>> Update(
        Guid id,
        [FromBody] MatchRequest request,
        CancellationToken cancellationToken)
    {
        var userId = CurrentUser.GetId(User);
        if (userId is null)
        {
            return Unauthorized();
        }

        var match = await MatchQuery()
            .FirstOrDefaultAsync(item => item.Id == id && item.UserId == userId, cancellationToken);
        if (match is null)
        {
            return NotFound(new { message = "Partida não encontrada." });
        }

        var prepared = await PrepareAsync(userId.Value, request, cancellationToken);
        if (prepared.Error is not null)
        {
            return BadRequest(new { message = prepared.Error });
        }

        var effortError = MatchEffort.Validate(request.DurationMinutes, request.DistanceKm, request.Calories, request.AvgHeartRate);
        if (effortError is not null)
        {
            return BadRequest(new { message = effortError });
        }

        var opponent = prepared.Opponent!;
        match.OpponentId = opponent.Id;
        match.Opponent = opponent;
        match.Score = request.Score.Trim();
        match.Won = request.Won;
        match.CourtType = prepared.CourtType!;
        match.Sport = prepared.Sport!;
        match.PartnerName = prepared.PartnerName;
        match.PartnerId = prepared.PartnerId;
        match.SecondOpponentName = prepared.SecondOpponentName;
        match.SecondOpponentId = prepared.SecondOpponentId;
        match.RacketId = prepared.RacketId;
        if (request.SurfaceSpecified)
        {
            match.Surface = prepared.Surface;
        }
        match.PlayedAt = request.PlayedAt?.ToUniversalTime() ?? match.PlayedAt;
        match.Notes = TrimToNull(request.Notes);
        match.Strengths = TrimToNull(request.Strengths);
        match.Weaknesses = TrimToNull(request.Weaknesses);
        match.OpponentStrengths = TrimToNull(request.OpponentStrengths);
        match.OpponentWeaknesses = TrimToNull(request.OpponentWeaknesses);
        match.DurationMinutes = request.DurationMinutes;
        match.DistanceKm = request.DistanceKm;
        match.Calories = request.Calories;
        match.AvgHeartRate = request.AvgHeartRate;
        match.MatchType = request.MatchType == "doubles" ? "doubles" : "singles";
        if (match.MatchType != "doubles")
        {
            match.PartnerName = null;
            match.PartnerId = null;
            match.SecondOpponentName = null;
            match.SecondOpponentId = null;
        }

        await db.SaveChangesAsync(cancellationToken);
        await MatchLinks.ResetAfterEditAsync(db, match, cancellationToken);
        var updated = await MatchQuery().FirstAsync(item => item.Id == match.Id, cancellationToken);
        return Ok(ToResponse(updated));
    }

    [HttpDelete("{id:guid}")]
    public async Task<IActionResult> Delete(Guid id, CancellationToken cancellationToken)
    {
        var userId = CurrentUser.GetId(User);
        if (userId is null)
        {
            return Unauthorized();
        }

        var match = await db.Matches.FirstOrDefaultAsync(
            item => item.Id == id && item.UserId == userId,
            cancellationToken);
        if (match is null)
        {
            return NotFound(new { message = "Partida não encontrada." });
        }

        await MatchLinks.UnlinkOnDeleteAsync(db, match, cancellationToken);
        db.Matches.Remove(match);
        await db.SaveChangesAsync(cancellationToken);
        return NoContent();
    }

    [HttpPost("restore")]
    public async Task<IActionResult> Restore(
        [FromBody] RestoreMatchesRequest request,
        CancellationToken cancellationToken)
    {
        var userId = CurrentUser.GetId(User);
        if (userId is null)
        {
            return Unauthorized();
        }

        foreach (var item in request.Matches ?? [])
        {
            var existing = await db.Matches.FirstOrDefaultAsync(match => match.Id == item.Id, cancellationToken);
            if (existing is not null)
            {
                if (existing.UserId != userId)
                {
                    return NotFound(new { message = "Partida não encontrada." });
                }

                continue;
            }

            var opponent = await db.Opponents.FirstOrDefaultAsync(
                opponent => opponent.Id == item.OpponentId && opponent.UserId == userId,
                cancellationToken);
            if (opponent is null)
            {
                return BadRequest(new { message = "Não foi possível desfazer: o adversário não existe mais." });
            }

            Guid? partnerId = null;
            if (item.PartnerId is Guid partner)
            {
                partnerId = await db.Opponents.AnyAsync(
                    row => row.Id == partner && row.UserId == userId,
                    cancellationToken)
                    ? partner
                    : null;
            }

            Guid? secondId = null;
            if (item.SecondOpponentId is Guid second)
            {
                secondId = await db.Opponents.AnyAsync(
                    row => row.Id == second && row.UserId == userId,
                    cancellationToken)
                    ? second
                    : null;
            }

            Guid? racketId = null;
            if (item.RacketId is Guid racket)
            {
                racketId = await db.Rackets.AnyAsync(
                    row => row.Id == racket && row.UserId == userId,
                    cancellationToken)
                    ? racket
                    : null;
            }

            db.Matches.Add(new Match
            {
                Id = item.Id,
                UserId = userId.Value,
                OpponentId = opponent.Id,
                PlayedAt = item.PlayedAt.ToUniversalTime(),
                Score = item.Score,
                Won = item.Won,
                CourtType = item.CourtType,
                Sport = string.IsNullOrWhiteSpace(item.Sport) ? Sports.Tennis : item.Sport,
                PartnerName = TrimToNull(item.PartnerName),
                PartnerId = partnerId,
                SecondOpponentName = TrimToNull(item.SecondOpponentName),
                SecondOpponentId = secondId,
                RacketId = racketId,
                Surface = item.Surface,
                Notes = TrimToNull(item.Notes),
                Strengths = TrimToNull(item.Strengths),
                Weaknesses = TrimToNull(item.Weaknesses),
                OpponentStrengths = TrimToNull(item.OpponentStrengths),
                OpponentWeaknesses = TrimToNull(item.OpponentWeaknesses),
                DurationMinutes = item.DurationMinutes,
                DistanceKm = item.DistanceKm,
                Calories = item.Calories,
                AvgHeartRate = item.AvgHeartRate,
            });
        }

        await db.SaveChangesAsync(cancellationToken);
        return NoContent();
    }

    private IQueryable<Match> MatchQuery() =>
        db.Matches
            .Include(match => match.Opponent)
            .Include(match => match.Partner)
            .Include(match => match.SecondOpponent)
            .Include(match => match.Racket);

    private async Task<(Opponent? Opponent, string? Sport, string? CourtType, string? PartnerName, Guid? PartnerId, string? SecondOpponentName, Guid? SecondOpponentId, Guid? RacketId, string? Surface, string? Error)> PrepareAsync(
        Guid userId,
        MatchRequest request,
        CancellationToken cancellationToken)
    {
        var sport = string.IsNullOrWhiteSpace(request.Sport) ? Sports.Tennis : Sports.Normalize(request.Sport);
        if (sport is null)
        {
            return (null, null, null, null, null, null, null, null, null, "Esporte inválido.");
        }

        var user = await db.Users.FirstOrDefaultAsync(item => item.Id == userId, cancellationToken);
        if (user is not null && !Sports.Contains(user.Sports, sport))
        {
            return (null, null, null, null, null, null, null, null, null, "Esse esporte não está no seu perfil.");
        }

        var scoreError = ScoreRules.Validate(request.Score, request.Won, sport);
        if (scoreError is not null)
        {
            return (null, null, null, null, null, null, null, null, null, scoreError);
        }

        string courtType;
        if (Sports.CourtApplies(sport))
        {
            if (request.CourtType is null || !CourtTypes.Contains(request.CourtType))
            {
                return (null, null, null, null, null, null, null, null, null, "Tipo de quadra inválido.");
            }

            courtType = request.CourtType;
        }
        else
        {
            courtType = "";
        }

        var opponent = await db.Opponents.FirstOrDefaultAsync(
            item => item.Id == request.OpponentId && item.UserId == userId,
            cancellationToken);
        if (opponent is null)
        {
            return (null, null, null, null, null, null, null, null, null, "Adversário não encontrado.");
        }

        if (!Sports.Contains(opponent.Sports, sport))
        {
            opponent.Sports = Sports.Add(opponent.Sports, sport);
        }

        Guid? racketId = null;
        if (request.RacketId is Guid requestedRacket)
        {
            var ownsRacket = await db.Rackets.AnyAsync(
                racket => racket.Id == requestedRacket && racket.UserId == userId,
                cancellationToken);
            if (!ownsRacket)
            {
                return (null, null, null, null, null, null, null, null, null, "Raquete não encontrada.");
            }

            racketId = requestedRacket;
        }

        string? partnerName = null;
        Guid? partnerId = null;
        string? secondName = null;
        Guid? secondId = null;
        if (Sports.IsDoublesSport(sport))
        {
            (partnerId, partnerName, var partnerError) = await ResolvePlayerAsync(
                userId, request.PartnerId, request.PartnerName, sport, cancellationToken);
            if (partnerError is not null)
            {
                return (null, null, null, null, null, null, null, null, null, partnerError);
            }

            (secondId, secondName, var secondError) = await ResolvePlayerAsync(
                userId, request.SecondOpponentId, request.SecondOpponentName, sport, cancellationToken);
            if (secondError is not null)
            {
                return (null, null, null, null, null, null, null, null, null, secondError);
            }
        }

        return (opponent, sport, courtType, partnerName, partnerId, secondName, secondId, racketId, Surfaces.Normalize(request.Surface), null);
    }

    private async Task<(Guid? Id, string? Name, string? Error)> ResolvePlayerAsync(
        Guid userId,
        Guid? requestedId,
        string? requestedName,
        string sport,
        CancellationToken cancellationToken)
    {
        if (requestedId is not Guid playerId)
        {
            return (null, TrimToNull(requestedName), null);
        }

        var player = await db.Opponents.FirstOrDefaultAsync(
            item => item.Id == playerId && item.UserId == userId,
            cancellationToken);
        if (player is null)
        {
            return (null, null, "Jogador não encontrado.");
        }

        if (!Sports.Contains(player.Sports, sport))
        {
            player.Sports = Sports.Add(player.Sports, sport);
        }

        return (player.Id, player.Name, null);
    }

    [HttpGet("pending")]
    public async Task<ActionResult<IReadOnlyList<MatchResponse>>> Pending(CancellationToken cancellationToken)
    {
        var userId = CurrentUser.GetId(User);
        if (userId is null)
        {
            return Unauthorized();
        }

        var rows = await MatchQuery()
            .Where(item => item.UserId == userId && item.AwaitingUserId == userId && item.ConfirmationStatus == MatchLinks.Pending)
            .OrderByDescending(item => item.PlayedAt)
            .Take(20)
            .ToListAsync(cancellationToken);
        return Ok(rows.Select(ToResponse).ToList());
    }

    public sealed record ContestRequest(string? Note);

    [HttpPost("{id:guid}/confirm")]
    public Task<IActionResult> Confirm(Guid id, CancellationToken cancellationToken) =>
        ResolveConfirmation(id, MatchLinks.Confirmed, null, cancellationToken);

    [HttpPost("{id:guid}/contest")]
    public Task<IActionResult> Contest(Guid id, [FromBody] ContestRequest request, CancellationToken cancellationToken) =>
        ResolveConfirmation(id, MatchLinks.Contested, request.Note, cancellationToken);

    private async Task<IActionResult> ResolveConfirmation(Guid id, string status, string? note, CancellationToken cancellationToken)
    {
        var userId = CurrentUser.GetId(User);
        if (userId is null)
        {
            return Unauthorized();
        }

        var match = await db.Matches.FirstOrDefaultAsync(item => item.Id == id && item.UserId == userId, cancellationToken);
        if (match is null)
        {
            return NotFound(new { message = "Partida não encontrada." });
        }

        if (match.AwaitingUserId != userId)
        {
            return BadRequest(new { message = "Essa partida não está aguardando a sua confirmação." });
        }

        match.ConfirmationStatus = status;
        match.ConfirmationNote = string.IsNullOrWhiteSpace(note) ? null : note.Trim();
        match.AwaitingUserId = null;
        if (match.LinkedMatchId is Guid linkedId)
        {
            var other = await db.Matches.FirstOrDefaultAsync(item => item.Id == linkedId, cancellationToken);
            if (other is not null)
            {
                other.ConfirmationStatus = status;
                other.ConfirmationNote = match.ConfirmationNote;
                other.AwaitingUserId = null;
            }
        }

        await db.SaveChangesAsync(cancellationToken);
        var updated = await MatchQuery().FirstAsync(item => item.Id == match.Id, cancellationToken);
        return Ok(ToResponse(updated));
    }

    private MatchResponse ToResponse(Match match) =>
        new(
            match.Id,
            match.OpponentId,
            match.Opponent?.Name ?? "Adversário",
            match.Opponent?.Handedness ?? "Destro",
            match.Opponent?.Class,
            match.PlayedAt,
            match.Score,
            match.Won,
            match.CourtType,
            match.Notes,
            match.Strengths,
            match.Weaknesses,
            match.OpponentStrengths,
            match.OpponentWeaknesses,
            string.IsNullOrWhiteSpace(match.Sport) ? Sports.Tennis : match.Sport,
            match.Partner?.Name ?? match.PartnerName,
            match.PartnerId,
            match.SecondOpponent?.Name ?? match.SecondOpponentName,
            match.SecondOpponentId,
            match.RacketId,
            match.Racket?.Name,
            Sports.Parse(match.Opponent?.Sports),
            Surfaces.Effective(match.Surface, match.CourtType),
            match.DurationMinutes,
            match.DistanceKm,
            match.Calories,
            match.AvgHeartRate,
            match.ConfirmationStatus,
            match.ConfirmationNote,
            match.LinkedMatchId,
            match.TournamentName,
            match.AwaitingUserId == CurrentUser.GetId(User),
            string.IsNullOrWhiteSpace(match.MatchType) ? "singles" : match.MatchType);

    private static string? TrimToNull(string? value) =>
        string.IsNullOrWhiteSpace(value) ? null : value.Trim();
}
