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
[Route("api/matches")]
public sealed class MatchExchangeController(AppDbContext db) : ControllerBase
{
    public sealed record ImportIssue(int Line, string Message);

    public sealed record ImportPreviewRow(
        int Line,
        string OpponentName,
        bool OpponentWillBeCreated,
        string PlayedAt,
        string Score,
        string? Result,
        string Sport,
        string? Surface);

    public sealed record ImportResponse(bool Committed, int Created, IReadOnlyList<ImportPreviewRow> Rows, IReadOnlyList<ImportIssue> Issues);

    [HttpGet("export.csv")]
    public async Task<IActionResult> ExportCsv(CancellationToken cancellationToken)
    {
        var rows = await LoadRows(cancellationToken);
        if (rows is null)
        {
            return Unauthorized();
        }

        var csv = MatchExchange.ToCsv(rows);
        return File(System.Text.Encoding.UTF8.GetPreamble().Concat(System.Text.Encoding.UTF8.GetBytes(csv)).ToArray(), "text/csv", "partidas.csv");
    }

    [HttpGet("export.xlsx")]
    public async Task<IActionResult> ExportXlsx(CancellationToken cancellationToken)
    {
        var rows = await LoadRows(cancellationToken);
        if (rows is null)
        {
            return Unauthorized();
        }

        var table = new List<string[]>
        {
            MatchExchange.Header.Split(',')
        };
        foreach (var row in rows)
        {
            table.Add(
            [
                row.PlayedAt.ToString("yyyy-MM-dd"),
                row.Opponent,
                row.Score,
                MatchExchange.ResultLabel(row.Won),
                row.Sport,
                row.Surface ?? "",
                row.Partner ?? "",
                row.Second ?? "",
                row.Notes ?? "",
                row.DurationMinutes?.ToString(System.Globalization.CultureInfo.InvariantCulture) ?? "",
                row.DistanceKm?.ToString("0.##", System.Globalization.CultureInfo.GetCultureInfo("pt-BR")) ?? "",
                row.Calories?.ToString(System.Globalization.CultureInfo.InvariantCulture) ?? "",
                row.AvgHeartRate?.ToString(System.Globalization.CultureInfo.InvariantCulture) ?? ""
            ]);
        }

        return File(MatchExchange.ToXlsx(table), "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "partidas.xlsx");
    }

    [HttpPost("import")]
    [RequestSizeLimit(5_000_000)]
    public async Task<ActionResult<ImportResponse>> Import(
        IFormFile? file,
        [FromQuery] bool commit = false,
        CancellationToken cancellationToken = default)
    {
        var userId = CurrentUser.GetId(User);
        if (userId is null)
        {
            return Unauthorized();
        }

        if (file is null || file.Length == 0)
        {
            return BadRequest(new { message = "Envie um arquivo CSV ou XLSX." });
        }

        if (file.Length > 5_000_000)
        {
            return BadRequest(new { message = "O arquivo passa de 5 MB." });
        }

        await using var buffer = new MemoryStream();
        await file.CopyToAsync(buffer, cancellationToken);
        IReadOnlyList<string[]> table;
        try
        {
            table = MatchExchange.ReadTable(file.FileName, buffer.ToArray());
        }
        catch (Exception)
        {
            return BadRequest(new { message = "Não foi possível ler o arquivo." });
        }

        var user = await db.Users.FirstAsync(item => item.Id == userId, cancellationToken);
        var (prepared, issues) = MatchExchange.Validate(
            MatchExchange.ReadRows(table),
            sport => Sports.Contains(user.Sports, sport));

        var names = await db.Opponents
            .Where(item => item.UserId == userId)
            .Select(item => item.Name)
            .ToListAsync(cancellationToken);
        var known = new HashSet<string>(names.Select(name => name.Trim()), StringComparer.OrdinalIgnoreCase);
        var preview = prepared.Select(row =>
        {
            var exists = known.Contains(row.OpponentName);
            return new ImportPreviewRow(
                row.Line,
                row.OpponentName,
                !exists,
                row.PlayedAt.ToString("yyyy-MM-dd"),
                row.Score,
                MatchExchange.ResultLabel(row.Won),
                row.Sport,
                row.Surface);
        }).ToList();

        if (!commit || issues.Count > 0 || prepared.Count == 0)
        {
            return Ok(new ImportResponse(false, 0, preview, issues.Select(issue => new ImportIssue(issue.Line, issue.Message)).ToList()));
        }

        var opponents = await db.Opponents.Where(item => item.UserId == userId).ToListAsync(cancellationToken);
        var created = 0;
        foreach (var row in prepared)
        {
            var opponent = opponents.FirstOrDefault(item => string.Equals(item.Name.Trim(), row.OpponentName, StringComparison.OrdinalIgnoreCase));
            if (opponent is null)
            {
                opponent = new Opponent
                {
                    UserId = userId.Value,
                    Name = row.OpponentName,
                    Handedness = "Destro",
                    Sports = Sports.Format([row.Sport])
                };
                db.Opponents.Add(opponent);
                opponents.Add(opponent);
            }
            else if (!Sports.Contains(opponent.Sports, row.Sport))
            {
                opponent.Sports = Sports.Add(opponent.Sports, row.Sport);
            }

            var court = row.Surface is Surfaces.Clay or Surfaces.Hard or Surfaces.Grass ? row.Surface : "";
            db.Matches.Add(new Match
            {
                UserId = userId.Value,
                OpponentId = opponent.Id,
                Opponent = opponent,
                PlayedAt = row.PlayedAt,
                Score = row.Score,
                Won = row.Won,
                CourtType = court,
                Surface = row.Surface,
                Sport = row.Sport,
                PartnerName = row.PartnerName,
                SecondOpponentName = row.SecondOpponentName,
                Notes = row.Notes,
                DurationMinutes = row.DurationMinutes,
                DistanceKm = row.DistanceKm,
                Calories = row.Calories,
                AvgHeartRate = row.AvgHeartRate
            });
            created++;
        }

        await db.SaveChangesAsync(cancellationToken);
        return Ok(new ImportResponse(true, created, preview, []));
    }

    private async Task<List<(DateTime PlayedAt, string Opponent, string Score, bool? Won, string Sport, string? Surface, string? Partner, string? Second, string? Notes, int? DurationMinutes, decimal? DistanceKm, int? Calories, int? AvgHeartRate)>?> LoadRows(
        CancellationToken cancellationToken)
    {
        var userId = CurrentUser.GetId(User);
        if (userId is null)
        {
            return null;
        }

        var matches = await db.Matches
            .Include(match => match.Opponent)
            .Where(match => match.UserId == userId)
            .OrderByDescending(match => match.PlayedAt)
            .ToListAsync(cancellationToken);

        return matches.Select(match => (
            match.PlayedAt,
            match.Opponent?.Name ?? "Adversário",
            match.Score,
            match.Won,
            string.IsNullOrWhiteSpace(match.Sport) ? Sports.Tennis : match.Sport,
            Surfaces.Effective(match.Surface, match.CourtType),
            match.PartnerName,
            match.SecondOpponentName,
            match.Notes,
            match.DurationMinutes,
            match.DistanceKm,
            match.Calories,
            match.AvgHeartRate)).ToList();
    }
}
