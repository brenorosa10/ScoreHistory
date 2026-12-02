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
[Route("api/goals")]
public sealed class GoalsController(AppDbContext db) : ControllerBase
{
    public sealed record GoalRequest(string? Title, string? Metric, int Target, string? Period);

    public sealed record GoalResponse(Guid Id, string Title, string Metric, int Target, string Period, int Progress, bool Done);

    public sealed record AchievementResponse(string Id, string Title, string Description, bool Unlocked, int Progress, int Target);

    public sealed record GoalsOverview(IReadOnlyList<GoalResponse> Goals, IReadOnlyList<AchievementResponse> Achievements);

    [HttpGet]
    public async Task<ActionResult<GoalsOverview>> List(CancellationToken cancellationToken)
    {
        var userId = CurrentUser.GetId(User);
        if (userId is null)
        {
            return Unauthorized();
        }

        var goals = await db.Goals
            .Where(goal => goal.UserId == userId)
            .OrderByDescending(goal => goal.CreatedAt)
            .ToListAsync(cancellationToken);
        var matches = await db.Matches
            .Where(match => match.UserId == userId)
            .Select(match => new { match.PlayedAt, match.Won })
            .ToListAsync(cancellationToken);

        var now = DateTime.UtcNow;
        var responses = goals.Select(goal =>
        {
            var (start, end) = GoalRules.Window(goal.Period, now);
            var slice = matches.Where(match => match.PlayedAt >= start && match.PlayedAt < end);
            var progress = goal.Metric == GoalRules.Wins
                ? slice.Count(match => match.Won == true)
                : slice.Count();
            return new GoalResponse(goal.Id, goal.Title, goal.Metric, goal.Target, goal.Period, progress, progress >= goal.Target);
        }).ToList();

        var ordered = matches.OrderBy(match => match.PlayedAt).Select(match => match.Won).ToList();
        var streak = WinRateMath.BestWinStreak(ordered);
        var played = matches.Count;
        var achievements = new List<AchievementResponse>
        {
            new("streak-5", "5 vitórias seguidas", "Vença cinco partidas em sequência.", streak >= 5, Math.Min(streak, 5), 5),
            new("matches-10", "10 partidas", "Registre 10 partidas.", played >= 10, Math.Min(played, 10), 10),
            new("matches-50", "50 partidas", "Registre 50 partidas.", played >= 50, Math.Min(played, 50), 50),
            new("matches-100", "100 partidas", "Registre 100 partidas.", played >= 100, Math.Min(played, 100), 100)
        };

        return Ok(new GoalsOverview(responses, achievements));
    }

    [HttpPost]
    public async Task<ActionResult<GoalResponse>> Create([FromBody] GoalRequest request, CancellationToken cancellationToken)
    {
        var userId = CurrentUser.GetId(User);
        if (userId is null)
        {
            return Unauthorized();
        }

        var metric = GoalRules.NormalizeMetric(request.Metric);
        var period = GoalRules.NormalizePeriod(request.Period);
        if (metric is null || period is null)
        {
            return BadRequest(new { message = "Meta inválida. Escolha partidas ou vitórias, e mês, ano ou total." });
        }

        if (request.Target is < 1 or > 999)
        {
            return BadRequest(new { message = "A meta precisa ficar entre 1 e 999." });
        }

        var title = string.IsNullOrWhiteSpace(request.Title)
            ? GoalRules.DefaultTitle(metric, request.Target, period)
            : request.Title.Trim();
        if (title.Length > 120)
        {
            title = title[..120];
        }

        var goal = new Goal
        {
            UserId = userId.Value,
            Title = title,
            Metric = metric,
            Target = request.Target,
            Period = period
        };
        db.Goals.Add(goal);
        await db.SaveChangesAsync(cancellationToken);
        return Created($"/api/goals/{goal.Id}", new GoalResponse(goal.Id, goal.Title, goal.Metric, goal.Target, goal.Period, 0, false));
    }

    [HttpDelete("{id:guid}")]
    public async Task<IActionResult> Delete(Guid id, CancellationToken cancellationToken)
    {
        var userId = CurrentUser.GetId(User);
        if (userId is null)
        {
            return Unauthorized();
        }

        var goal = await db.Goals.FirstOrDefaultAsync(item => item.Id == id && item.UserId == userId, cancellationToken);
        if (goal is null)
        {
            return NotFound(new { message = "Meta não encontrada." });
        }

        db.Goals.Remove(goal);
        await db.SaveChangesAsync(cancellationToken);
        return NoContent();
    }
}
