using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using ScoreHistory.Api.Auth;
using ScoreHistory.Api.Data;
using ScoreHistory.Api.Services;

namespace ScoreHistory.Api.Controllers;

[ApiController]
[Authorize]
[Route("api/stats")]
public sealed class StatsController(AppDbContext db) : ControllerBase
{
    public sealed record SeriesPoint(string Label, DateTime At, int Played, int Wins, int Losses, int Draws, int WinRate);

    public sealed record StatsResponse(
        int Played,
        int Wins,
        int Losses,
        int Draws,
        int WinRate,
        DateTime From,
        DateTime To,
        IReadOnlyList<SeriesPoint> Series);

    public sealed record SetLine(string Label, int Mine, int Theirs);

    public sealed record SetHistoryItem(
        Guid MatchId,
        DateTime PlayedAt,
        string Score,
        bool? Won,
        string Sport,
        IReadOnlyList<SetLine> Sets);

    [HttpGet]
    public async Task<ActionResult<StatsResponse>> Get(
        [FromQuery] string? period,
        [FromQuery] DateTime? from,
        [FromQuery] DateTime? to,
        [FromQuery] string? sport,
        [FromQuery] string? surface,
        CancellationToken cancellationToken)
    {
        var userId = CurrentUser.GetId(User);
        if (userId is null)
        {
            return Unauthorized();
        }

        var sportFilter = Sports.Normalize(sport);
        if (!string.IsNullOrWhiteSpace(sport) && sportFilter is null)
        {
            return BadRequest(new { message = "Esporte inválido." });
        }

        var (start, end) = ResolveWindow(period, from, to);
        var query = db.Matches.Where(match => match.UserId == userId && match.PlayedAt >= start && match.PlayedAt < end);
        if (sportFilter is not null)
        {
            query = query.Where(match => match.Sport == sportFilter);
        }

        var rows = await query
            .Select(match => new { match.PlayedAt, match.Won, match.Surface, match.CourtType })
            .ToListAsync(cancellationToken);

        if (!string.IsNullOrWhiteSpace(surface))
        {
            if (surface == "__none__")
            {
                rows = rows.Where(row => Surfaces.Effective(row.Surface, row.CourtType) is null).ToList();
            }
            else
            {
                var wanted = Surfaces.Normalize(surface);
                rows = rows.Where(row => Surfaces.Effective(row.Surface, row.CourtType) == wanted).ToList();
            }
        }

        var wins = rows.Count(row => row.Won == true);
        var losses = rows.Count(row => row.Won == false);
        var draws = rows.Count - wins - losses;
        var series = WinRateMath.Cumulative(rows.Select(row => new WinRateMath.Sample(row.PlayedAt, row.Won)).ToList());
        return Ok(new StatsResponse(
            rows.Count,
            wins,
            losses,
            draws,
            WinRateMath.Percent(wins, losses),
            start,
            end,
            series.Select(point => new SeriesPoint(point.Label, point.At, point.Played, point.Wins, point.Losses, point.Draws, point.WinRate)).ToList()));
    }

    [HttpGet("opponent/{opponentId:guid}/sets")]
    public async Task<ActionResult<IReadOnlyList<SetHistoryItem>>> Sets(Guid opponentId, CancellationToken cancellationToken)
    {
        var userId = CurrentUser.GetId(User);
        if (userId is null)
        {
            return Unauthorized();
        }

        var owns = await db.Opponents.AnyAsync(item => item.Id == opponentId && item.UserId == userId, cancellationToken);
        if (!owns)
        {
            return NotFound(new { message = "Adversário não encontrado." });
        }

        var matches = await db.Matches
            .Where(match => match.UserId == userId && match.OpponentId == opponentId)
            .OrderByDescending(match => match.PlayedAt)
            .Select(match => new { match.Id, match.PlayedAt, match.Score, match.Won, match.Sport })
            .ToListAsync(cancellationToken);

        return Ok(matches.Select(match => new SetHistoryItem(
            match.Id,
            match.PlayedAt,
            match.Score,
            match.Won,
            string.IsNullOrWhiteSpace(match.Sport) ? Sports.Tennis : match.Sport,
            ScoreSets.Parse(match.Score).Select(set => new SetLine(set.Label, set.Mine, set.Theirs)).ToList())).ToList());
    }

    public static (DateTime Start, DateTime End) ResolveWindow(string? period, DateTime? from, DateTime? to)
    {
        var now = DateTime.UtcNow;
        var normalized = (period ?? "month").Trim().ToLowerInvariant();
        if (normalized is "range" or "intervalo")
        {
            var start = (from ?? now.AddMonths(-1)).ToUniversalTime();
            var end = (to ?? now).ToUniversalTime().Date.AddDays(1);
            if (end <= start)
            {
                end = start.AddDays(1);
            }

            return (start, end);
        }

        var window = GoalRules.Window(normalized is "year" or "ano" ? GoalRules.Year : GoalRules.Month, now);
        return window;
    }
}
