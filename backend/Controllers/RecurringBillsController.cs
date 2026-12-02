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
[Route("api/finance/recurring")]
public sealed class RecurringBillsController(AppDbContext db) : ControllerBase
{
    public sealed record RecurringRequest(string? Label, string? Category, decimal Amount, int DueDay);

    public sealed record RecurringResponse(
        Guid Id,
        string Label,
        string Category,
        decimal Amount,
        int DueDay,
        bool Active,
        int? LastPaidYear,
        int? LastPaidMonth,
        string Attention,
        string OpenDue);

    public sealed record PayRequest(int? Year, int? Month);

    [HttpGet]
    public async Task<ActionResult<IReadOnlyList<RecurringResponse>>> List(CancellationToken cancellationToken)
    {
        var userId = CurrentUser.GetId(User);
        if (userId is null)
        {
            return Unauthorized();
        }

        var bills = await db.RecurringBills.AsNoTracking()
            .Where(bill => bill.UserId == userId && bill.Active)
            .OrderBy(bill => bill.DueDay)
            .ToListAsync(cancellationToken);
        var today = DateOnly.FromDateTime(DateTime.UtcNow);
        return Ok(bills.Select(bill => ToResponse(bill, today)).ToList());
    }

    [HttpPost]
    public async Task<ActionResult<RecurringResponse>> Create(
        [FromBody] RecurringRequest request,
        CancellationToken cancellationToken)
    {
        var userId = CurrentUser.GetId(User);
        if (userId is null)
        {
            return Unauthorized();
        }

        if (!TryValidate(request, out var error))
        {
            return BadRequest(new { message = error });
        }

        var bill = new RecurringBill
        {
            UserId = userId.Value,
            Label = request.Label!.Trim(),
            Category = request.Category!.Trim(),
            Amount = decimal.Round(request.Amount, 2, MidpointRounding.AwayFromZero),
            DueDay = request.DueDay
        };
        db.RecurringBills.Add(bill);
        await db.SaveChangesAsync(cancellationToken);
        return Created($"/api/finance/recurring/{bill.Id}", ToResponse(bill, DateOnly.FromDateTime(DateTime.UtcNow)));
    }

    [HttpDelete("{id:guid}")]
    public async Task<IActionResult> Delete(Guid id, CancellationToken cancellationToken)
    {
        var userId = CurrentUser.GetId(User);
        if (userId is null)
        {
            return Unauthorized();
        }

        var bill = await db.RecurringBills.FirstOrDefaultAsync(
            item => item.Id == id && item.UserId == userId,
            cancellationToken);
        if (bill is null)
        {
            return NotFound(new { message = "Despesa recorrente não encontrada." });
        }

        bill.Active = false;
        await db.SaveChangesAsync(cancellationToken);
        return NoContent();
    }

    [HttpPost("{id:guid}/pay")]
    public async Task<ActionResult<FinanceController.ExpenseResponse>> Pay(
        Guid id,
        [FromBody] PayRequest? request,
        CancellationToken cancellationToken)
    {
        var userId = CurrentUser.GetId(User);
        if (userId is null)
        {
            return Unauthorized();
        }

        var bill = await db.RecurringBills.FirstOrDefaultAsync(
            item => item.Id == id && item.UserId == userId && item.Active,
            cancellationToken);
        if (bill is null)
        {
            return NotFound(new { message = "Despesa recorrente não encontrada." });
        }

        var today = DateOnly.FromDateTime(DateTime.UtcNow);
        var year = request?.Year ?? today.Year;
        var month = request?.Month ?? today.Month;
        if (month is < 1 or > 12 || year < 2000 || year > 2100)
        {
            return BadRequest(new { message = "Período inválido." });
        }

        if (RecurringSchedule.PaidFor(bill.LastPaidYear, bill.LastPaidMonth, year, month))
        {
            return Conflict(new { message = "Este período já foi marcado como pago." });
        }

        var due = RecurringSchedule.DueDate(year, month, bill.DueDay);
        var expense = new Expense
        {
            UserId = userId.Value,
            OccurredAt = DateTime.SpecifyKind(due.ToDateTime(TimeOnly.MinValue), DateTimeKind.Utc),
            Category = bill.Category,
            Amount = bill.Amount,
            Note = bill.Label
        };
        db.Expenses.Add(expense);
        bill.LastPaidYear = year;
        bill.LastPaidMonth = month;
        await db.SaveChangesAsync(cancellationToken);
        return Ok(new FinanceController.ExpenseResponse(
            expense.Id,
            expense.OccurredAt,
            expense.Category,
            expense.Amount,
            null,
            null,
            null,
            null,
            expense.Note));
    }

    private static bool TryValidate(RecurringRequest request, out string error)
    {
        if (string.IsNullOrWhiteSpace(request.Label))
        {
            error = "Informe um nome para a despesa.";
            return false;
        }

        if (request.Label.Trim().Length > 120)
        {
            error = "O nome deve ter no máximo 120 caracteres.";
            return false;
        }

        if (request.Category is null || !FinanceController.Categories.Contains(request.Category))
        {
            error = "Categoria inválida.";
            return false;
        }

        if (request.Amount <= 0 || request.Amount > 1_000_000)
        {
            error = "Informe um valor maior que zero.";
            return false;
        }

        if (request.DueDay is < 1 or > 31)
        {
            error = "O dia de vencimento deve estar entre 1 e 31.";
            return false;
        }

        error = "";
        return true;
    }

    private static RecurringResponse ToResponse(RecurringBill bill, DateOnly today)
    {
        var open = RecurringSchedule.OpenPeriod(bill.DueDay, bill.LastPaidYear, bill.LastPaidMonth, today);
        var attention = RecurringSchedule.Attention(open.Due, today);
        return new RecurringResponse(
            bill.Id,
            bill.Label,
            bill.Category,
            bill.Amount,
            bill.DueDay,
            bill.Active,
            bill.LastPaidYear,
            bill.LastPaidMonth,
            attention.ToString().ToLowerInvariant(),
            open.Due.ToString("yyyy-MM-dd"));
    }
}
