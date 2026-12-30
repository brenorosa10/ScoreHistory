using System.Security.Claims;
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
[Route("api/auth")]
public sealed class AuthController(
    UserStore users,
    JwtTokenService tokens,
    AppDbContext db,
    IEmailSender email,
    ForgotPasswordLimiter limiter,
    EmailRateLimiter emails,
    IConfiguration configuration,
    ILogger<AuthController> logger) : ControllerBase
{
    public const string GenericResetMessage =
        "Se o email estiver cadastrado, enviaremos um link para redefinir a senha.";

    public sealed record LoginRequest(string Email, string Password);

    public sealed record AuthResponse(string AccessToken, string TokenType, DateTime ExpiresAtUtc, string Email);

    public sealed record MeResponse(string Id, string Email, string? Name, IReadOnlyList<string> Sports, bool SportsConfirmed);

    public sealed record ForgotPasswordRequest(string? Email);

    public sealed record ResetPasswordRequest(string? Token, string? NewPassword);

    public sealed record ChangePasswordRequest(string? CurrentPassword, string? NewPassword);

    [HttpPost("login")]
    [AllowAnonymous]
    [EnableRateLimiting("sensitive")]
    public async Task<ActionResult<AuthResponse>> Login(
        [FromBody] LoginRequest request,
        CancellationToken cancellationToken)
    {
        if (!await emails.AllowAsync(request.Email))
        {
            return StatusCode(StatusCodes.Status429TooManyRequests, new { message = EmailRateLimiter.TooManyMessage });
        }

        var user = await users.FindByEmailAsync(request.Email, cancellationToken);
        if (user is null || !users.VerifyPassword(user, request.Password))
        {
            return Unauthorized(new { message = "Credenciais inválidas." });
        }

        return Ok(IssueToken(user));
    }

    [HttpGet("me")]
    [Authorize]
    public async Task<ActionResult<MeResponse>> Me(CancellationToken cancellationToken)
    {
        var id = User.FindFirstValue(ClaimTypes.NameIdentifier) ?? User.FindFirstValue("sub");
        if (id is null || !Guid.TryParse(id, out var userId))
        {
            return Unauthorized();
        }

        var user = await users.FindByIdAsync(userId, cancellationToken);
        if (user is null)
        {
            return Unauthorized();
        }

        return Ok(new MeResponse(user.Id.ToString(), user.Email, user.Name, Sports.Parse(user.Sports), user.SportsConfirmed));
    }

    [HttpPost("forgot-password")]
    [AllowAnonymous]
    [EnableRateLimiting("sensitive")]
    public async Task<IActionResult> ForgotPassword(
        [FromBody] ForgotPasswordRequest request,
        CancellationToken cancellationToken)
    {
        var ip = HttpContext.Connection.RemoteIpAddress?.ToString() ?? "unknown";
        if (!limiter.Allow(ip, DateTime.UtcNow))
        {
            return StatusCode(StatusCodes.Status429TooManyRequests, new
            {
                message = "Muitas tentativas. Tente novamente em alguns minutos."
            });
        }

        var emailAddress = request.Email?.Trim() ?? "";
        if (emailAddress.Length > 0 && !await emails.AllowAsync(emailAddress))
        {
            return StatusCode(StatusCodes.Status429TooManyRequests, new { message = EmailRateLimiter.TooManyMessage });
        }

        if (emailAddress.Length > 0)
        {
            var user = await users.FindByEmailAsync(emailAddress, cancellationToken);
            if (user is not null)
            {
                await IssueResetAsync(user, cancellationToken);
            }
        }

        return Ok(new { message = GenericResetMessage });
    }

    [HttpPost("reset-password")]
    [AllowAnonymous]
    [EnableRateLimiting("sensitive")]
    public async Task<IActionResult> ResetPassword(
        [FromBody] ResetPasswordRequest request,
        CancellationToken cancellationToken)
    {
        if (string.IsNullOrWhiteSpace(request.Token) || string.IsNullOrWhiteSpace(request.NewPassword))
        {
            return BadRequest(new { message = "Informe o token e a nova senha." });
        }

        if (PasswordPolicy.Error(request.NewPassword) is string resetError)
        {
            return BadRequest(new { message = resetError });
        }

        var hash = TokenHash.Sha256(request.Token.Trim());
        var stored = await db.PasswordResetTokens
            .FirstOrDefaultAsync(item => item.TokenHash == hash, cancellationToken);
        if (stored is null || stored.UsedAtUtc is not null || stored.ExpiresAtUtc < DateTime.UtcNow)
        {
            return BadRequest(new { message = "Link inválido ou expirado." });
        }

        var user = await users.FindByIdAsync(stored.UserId, cancellationToken);
        if (user is null)
        {
            return BadRequest(new { message = "Link inválido ou expirado." });
        }

        await InvalidateResetTokensAsync(user.Id, cancellationToken);
        await users.SetPasswordAsync(user, request.NewPassword, cancellationToken);
        return Ok(new { message = "Senha atualizada. Você já pode entrar." });
    }

    [HttpPost("change-password")]
    [Authorize]
    public async Task<IActionResult> ChangePassword(
        [FromBody] ChangePasswordRequest request,
        CancellationToken cancellationToken)
    {
        var userId = CurrentUser.GetId(User);
        if (userId is null)
        {
            return Unauthorized();
        }

        if (string.IsNullOrWhiteSpace(request.CurrentPassword) || string.IsNullOrWhiteSpace(request.NewPassword))
        {
            return BadRequest(new { message = "Informe a senha atual e a nova senha." });
        }

        if (PasswordPolicy.Error(request.NewPassword) is string changeError)
        {
            return BadRequest(new { message = changeError });
        }

        var user = await users.FindByIdAsync(userId.Value, cancellationToken);
        if (user is null || !users.VerifyPassword(user, request.CurrentPassword))
        {
            return BadRequest(new { message = "Senha atual incorreta." });
        }

        await InvalidateResetTokensAsync(user.Id, cancellationToken);
        await users.SetPasswordAsync(user, request.NewPassword, cancellationToken);
        var refreshed = await users.FindByIdAsync(user.Id, cancellationToken) ?? user;
        var issued = IssueToken(refreshed);
        return Ok(new { message = "Senha alterada.", accessToken = issued.AccessToken, expiresAtUtc = issued.ExpiresAtUtc });
    }

    private async Task InvalidateResetTokensAsync(Guid userId, CancellationToken cancellationToken)
    {
        var open = await db.PasswordResetTokens
            .Where(item => item.UserId == userId && item.UsedAtUtc == null)
            .ToListAsync(cancellationToken);
        var now = DateTime.UtcNow;
        foreach (var item in open)
        {
            item.UsedAtUtc = now;
        }

        if (open.Count > 0)
        {
            await db.SaveChangesAsync(cancellationToken);
        }
    }

    private async Task IssueResetAsync(User user, CancellationToken cancellationToken)
    {
        await InvalidateResetTokensAsync(user.Id, cancellationToken);
        var raw = TokenHash.NewToken();
        db.PasswordResetTokens.Add(new PasswordResetToken
        {
            UserId = user.Id,
            TokenHash = TokenHash.Sha256(raw),
            ExpiresAtUtc = DateTime.UtcNow.AddMinutes(30)
        });
        await db.SaveChangesAsync(cancellationToken);

        var publicUrl = configuration["App:PublicUrl"]?.TrimEnd('/') ?? "http://localhost:5173";
        var link = $"{publicUrl}/redefinir-senha?token={Uri.EscapeDataString(raw)}";
        var body =
            "Recebemos um pedido para redefinir a senha da sua conta no ScoreHistory.\n\n" +
            $"Abra este link (válido por 30 minutos, uso único):\n{link}\n\n" +
            "Se você não pediu a redefinição, ignore este e-mail.";

        if (!email.IsConfigured)
        {
            logger.LogInformation("SMTP não configurado; redefinição de senha registrada sem envio.");
            return;
        }

        try
        {
            await email.SendAsync(user.Email, "Redefinir senha — ScoreHistory", body, cancellationToken);
        }
        catch (Exception ex)
        {
            logger.LogWarning(ex, "Falha ao enviar e-mail de redefinição.");
        }
    }

    private AuthResponse IssueToken(User user)
    {
        var (token, expiresAtUtc) = tokens.CreateAccessToken(user);
        return new AuthResponse(token, "Bearer", expiresAtUtc, user.Email);
    }
}
