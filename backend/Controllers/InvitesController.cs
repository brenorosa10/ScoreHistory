using System.Security.Cryptography;
using System.Text;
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
[Authorize]
[Route("api/invites")]
public sealed class InvitesController(AppDbContext db) : ControllerBase
{
    public sealed record InvitePreview(string InviterName, string OpponentName, DateTime ExpiresAt, string Status);
    public sealed record AcceptRequest(bool ImportMatches);

    [HttpGet("{token}")]
    [EnableRateLimiting("sensitive")]
    public async Task<ActionResult<InvitePreview>> Preview(string token, CancellationToken cancellationToken)
    {
        var invite = await Find(token, cancellationToken);
        if (invite is null)
        {
            return NotFound(new { message = "Convite inválido ou expirado." });
        }

        var inviter = await db.Users.FirstAsync(item => item.Id == invite.InviterUserId, cancellationToken);
        var opponent = await db.Opponents.FirstAsync(item => item.Id == invite.OpponentId, cancellationToken);
        var status = invite.RevokedAtUtc is not null ? "revoked" : invite.ExpiresAtUtc < DateTime.UtcNow ? "expired" : "open";
        return Ok(new InvitePreview(Display(inviter), opponent.Name, invite.ExpiresAtUtc, status));
    }

    [HttpPost("{token}/accept")]
    [EnableRateLimiting("sensitive")]
    public async Task<IActionResult> Accept(string token, [FromBody] AcceptRequest request, CancellationToken cancellationToken)
    {
        var userId = CurrentUser.GetId(User);
        if (userId is null)
        {
            return Unauthorized();
        }

        var invite = await Find(token, cancellationToken);
        if (invite is null || invite.RevokedAtUtc is not null || invite.ExpiresAtUtc < DateTime.UtcNow)
        {
            return BadRequest(new { message = "Convite inválido ou expirado." });
        }

        if (invite.InviterUserId == userId)
        {
            return BadRequest(new { message = "Você não pode aceitar o próprio convite." });
        }

        var opponent = await db.Opponents.FirstAsync(item => item.Id == invite.OpponentId, cancellationToken);
        var taken = await db.Opponents.AnyAsync(
            item => item.UserId == invite.InviterUserId && item.LinkedUserId == userId && item.Id != opponent.Id,
            cancellationToken);
        if (taken)
        {
            return BadRequest(new { message = "Essa conta já está vinculada a outro adversário seu." });
        }

        opponent.LinkedUserId = userId;
        var me = await db.Users.FirstAsync(item => item.Id == userId, cancellationToken);
        var sport = Sports.Parse(opponent.Sports).FirstOrDefault() ?? Sports.Tennis;
        await MatchLinks.EnsureCounterpartAsync(db, userId.Value, invite.InviterUserId, Display(await db.Users.FirstAsync(item => item.Id == invite.InviterUserId, cancellationToken)), sport, cancellationToken);
        invite.RevokedAtUtc = DateTime.UtcNow;
        await db.SaveChangesAsync(cancellationToken);

        if (request.ImportMatches)
        {
            var past = await db.Matches
                .Include(item => item.Opponent)
                .Where(item => item.UserId == invite.InviterUserId && item.OpponentId == opponent.Id && item.LinkedMatchId == null)
                .ToListAsync(cancellationToken);
            foreach (var match in past)
            {
                await MatchLinks.MirrorNewMatchAsync(db, match, confirmed: true, cancellationToken);
            }
        }

        _ = me;
        return Ok(new { linked = true });
    }

    [HttpPost("{token}/decline")]
    public async Task<IActionResult> Decline(string token, CancellationToken cancellationToken)
    {
        var invite = await Find(token, cancellationToken);
        if (invite is null)
        {
            return NotFound(new { message = "Convite inválido ou expirado." });
        }

        invite.RevokedAtUtc = DateTime.UtcNow;
        await db.SaveChangesAsync(cancellationToken);
        return Ok(new { declined = true });
    }

    public static string Hash(string token)
    {
        var bytes = SHA256.HashData(Encoding.UTF8.GetBytes(token));
        return Convert.ToHexString(bytes).ToLowerInvariant();
    }

    private async Task<OpponentInvite?> Find(string token, CancellationToken cancellationToken)
    {
        var hash = Hash(token);
        return await db.OpponentInvites.FirstOrDefaultAsync(item => item.TokenHash == hash, cancellationToken);
    }

    private static string Display(User user) => string.IsNullOrWhiteSpace(user.Name) ? "Jogador" : user.Name;
}
