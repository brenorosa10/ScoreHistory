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

    public sealed record OpponentRecord(Guid OpponentId, string Name, int Played, int Wins, int Losses, int Draws);

    public sealed record RecordBoard(IReadOnlyList<OpponentRecord> MostWins, IReadOnlyList<OpponentRecord> MostLosses);

    public sealed record SetLine(string Label, int Mine, int Theirs, int? TiebreakMine, int? TiebreakTheirs);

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
        [FromQuery] string? matchType,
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

        if (matchType is "singles" or "doubles")
        {
            query = query.Where(match => match.MatchType == matchType);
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
            ScoreSets.Parse(match.Score).Select(set => new SetLine(set.Label, set.Mine, set.Theirs, set.TiebreakMine, set.TiebreakTheirs)).ToList())).ToList());
    }

    [HttpGet("records")]
    public async Task<ActionResult<RecordBoard>> Records(
        [FromQuery] string? period,
        [FromQuery] DateTime? from,
        [FromQuery] DateTime? to,
        [FromQuery] string? sport,
        [FromQuery] string? surface,
        [FromQuery] string? matchType,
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

        if (matchType is "singles" or "doubles")
        {
            query = query.Where(match => match.MatchType == matchType);
        }

        var rows = await query
            .Select(match => new
            {
                match.OpponentId,
                Name = match.Opponent!.Name,
                match.Won,
                match.Surface,
                match.CourtType,
            })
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

        var grouped = rows
            .GroupBy(match => new { match.OpponentId, match.Name })
            .Select(group => new OpponentRecord(
                group.Key.OpponentId,
                group.Key.Name,
                group.Count(),
                group.Count(match => match.Won == true),
                group.Count(match => match.Won == false),
                group.Count(match => match.Won == null)))
            .ToList();

        var wins = grouped
            .Where(item => item.Wins > 0)
            .OrderByDescending(item => item.Wins)
            .ThenByDescending(item => item.Wins - item.Losses)
            .Take(5)
            .ToList();
        var losses = grouped
            .Where(item => item.Losses > 0)
            .OrderByDescending(item => item.Losses)
            .ThenBy(item => item.Wins - item.Losses)
            .Take(5)
            .ToList();
        return Ok(new RecordBoard(wins, losses));
    }

    public static (DateTime Start, DateTime End) ResolveWindow(string? period, DateTime? from, DateTime? to)
    {
        var now = DateTime.UtcNow;
        var normalized = (period ?? "month").Trim().ToLowerInvariant();
        if (normalized is "range" or "intervalo")
        {
            var zone = GoalRules.Brazil();
            var start = from is null ? now.AddMonths(-1) : RangeBound(from.Value, zone, endOfDay: false);
            var end = to is null ? now : RangeBound(to.Value, zone, endOfDay: true);
            if (end <= start)
            {
                end = start.AddDays(1);
            }

            return (start, end);
        }

        var window = GoalRules.Window(normalized is "year" or "ano" ? GoalRules.Year : GoalRules.Month, now);
        return window;
    }

    private static DateTime RangeBound(DateTime value, TimeZoneInfo zone, bool endOfDay)
    {
        if (value.TimeOfDay == TimeSpan.Zero)
        {
            var local = endOfDay ? value.Date.AddDays(1) : value.Date;
            return TimeZoneInfo.ConvertTimeToUtc(DateTime.SpecifyKind(local, DateTimeKind.Unspecified), zone);
        }

        var instant = value.Kind == DateTimeKind.Unspecified
            ? DateTime.SpecifyKind(value, DateTimeKind.Utc)
            : value.ToUniversalTime();
        return endOfDay ? instant.AddTicks(1) : instant;
    }
}
