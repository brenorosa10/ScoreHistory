using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;
using ScoreHistory.Api.Auth;
using ScoreHistory.Api.Controllers;
using ScoreHistory.Api.Data;
using ScoreHistory.Api.Models;
using ScoreHistory.Api.Services;
using Xunit;

namespace ScoreHistory.Api.Tests;

public sealed class SecurityAuditTests
{
    [Fact]
    public async Task Demo_account_is_disabled_outside_development()
    {
        await using var db = await CreateDbAsync("demo-prod");
        var store = new UserStore(db);
        var user = await store.CreateAsync(DemoAccount.Email, "SenhaAntiga1", "Admin");
        var version = user.TokenVersion;

        await DemoAccount.ApplyAsync(store, development: false, developmentPassword: null);

        db.ChangeTracker.Clear();
        var reloaded = await db.Users.SingleAsync(item => item.Email == DemoAccount.Email);
        Assert.False(store.VerifyPassword(reloaded, "SenhaAntiga1"));
        Assert.True(reloaded.TokenVersion > version);
        Assert.Equal(1, await db.Users.CountAsync());
    }

    [Fact]
    public async Task Demo_account_is_seeded_only_in_development_when_password_is_configured()
    {
        await using var db = await CreateDbAsync("demo-dev");
        var store = new UserStore(db);

        await DemoAccount.ApplyAsync(store, development: true, developmentPassword: null);
        Assert.Null(await store.FindByEmailAsync(DemoAccount.Email));

        await DemoAccount.ApplyAsync(store, development: true, developmentPassword: "SenhaLocal1");
        var created = await store.FindByEmailAsync(DemoAccount.Email);
        Assert.NotNull(created);
        Assert.True(store.VerifyPassword(created, "SenhaLocal1"));
    }

    [Fact]
    public async Task Email_rate_limiter_returns_false_after_the_limit()
    {
        var limiter = new EmailRateLimiter(2, TimeSpan.FromMinutes(15));
        Assert.True(await limiter.AllowAsync("Ana@Example.com"));
        Assert.True(await limiter.AllowAsync("ana@example.com"));
        Assert.False(await limiter.AllowAsync("ANA@example.com"));
        Assert.Equal("Muitas tentativas. Tente novamente em alguns minutos.", EmailRateLimiter.TooManyMessage);
    }

    [Fact]
    public async Task Password_change_increments_token_version_and_old_claim_no_longer_matches()
    {
        await using var db = await CreateDbAsync("token-version");
        var store = new UserStore(db);
        var user = await store.CreateAsync("bia@example.com", "SenhaBoa1", "Bia");
        var tokens = new JwtTokenService(Options.Create(new JwtOptions
        {
            Issuer = "ScoreHistory",
            Audience = "ScoreHistory",
            Key = "local-dev-only-change-in-production-scorehistory-jwt-key",
            ExpirationMinutes = 10080
        }));
        var (token, expires) = tokens.CreateAccessToken(user);
        var jwt = new JwtSecurityTokenHandler().ReadJwtToken(token);
        var claim = jwt.Claims.Single(item => item.Type == "tv").Value;
        Assert.Equal(user.TokenVersion.ToString(), claim);
        Assert.InRange(expires, DateTime.UtcNow.AddDays(6), DateTime.UtcNow.AddDays(8));

        await store.SetPasswordAsync(user, "SenhaNova1");
        db.ChangeTracker.Clear();
        var reloaded = await db.Users.SingleAsync(item => item.Id == user.Id);
        Assert.NotEqual(claim, reloaded.TokenVersion.ToString());
    }

    [Fact]
    public async Task User_lookup_returns_not_found_for_another_account()
    {
        await using var db = await CreateDbAsync("users-f04");
        var store = new UserStore(db);
        var me = await store.CreateAsync("eu@example.com", "SenhaBoa1", "Eu");
        var other = await store.CreateAsync("outra@example.com", "SenhaBoa1", "Outra");
        var controller = new UsersController(store, new EmailRateLimiter())
        {
            ControllerContext = Context(me.Id)
        };

        var denied = await controller.GetById(other.Id, CancellationToken.None);
        Assert.IsType<NotFoundObjectResult>(denied.Result);

        var allowed = await controller.GetById(me.Id, CancellationToken.None);
        var ok = Assert.IsType<OkObjectResult>(allowed.Result);
        var body = Assert.IsType<UsersController.UserResponse>(ok.Value);
        Assert.Equal(me.Id, body.Id);
    }

    [Fact]
    public async Task Seed_reorder_rejects_a_category_from_another_tournament()
    {
        await using var db = await CreateDbAsync("seeds-f05");
        var owner = new User { Email = "dono@example.com", Name = "Dono", PasswordHash = "x" };
        db.Users.Add(owner);
        var mine = new Tournament { OwnerUserId = owner.Id, Name = "Meu", Format = "single" };
        var theirs = new Tournament { OwnerUserId = owner.Id, Name = "Outro", Format = "single" };
        db.Tournaments.AddRange(mine, theirs);
        var foreign = new TournamentCategory { TournamentId = theirs.Id, Name = "Geral", Format = "single" };
        db.TournamentCategories.Add(foreign);
        var player = new TournamentParticipant { TournamentId = theirs.Id, CategoryId = foreign.Id, Name = "Ana", Seed = 0 };
        db.TournamentParticipants.Add(player);
        await db.SaveChangesAsync();

        var controller = new TournamentEditController(db) { ControllerContext = Context(owner.Id) };
        var result = await controller.Seeds(mine.Id, foreign.Id, new TournamentEditController.SeedsRequest([player.Id]), CancellationToken.None);
        Assert.IsType<NotFoundObjectResult>(result);

        db.ChangeTracker.Clear();
        var unchanged = await db.TournamentParticipants.SingleAsync(item => item.Id == player.Id);
        Assert.Equal(0, unchanged.Seed);
    }

    [Fact]
    public void Export_prefixes_formula_cells()
    {
        Assert.Equal("'=1+1", MatchExchange.Neutralize("=1+1"));
        Assert.Equal("'+cmd", MatchExchange.Neutralize("+cmd"));
        Assert.Equal("'-2", MatchExchange.Neutralize("-2"));
        Assert.Equal("'@SUM(A1)", MatchExchange.Neutralize("@SUM(A1)"));
        Assert.Equal("Ana", MatchExchange.Neutralize("Ana"));

        var csv = MatchExchange.ToCsv(
        [
            (new DateTime(2026, 4, 2), "=1+1", "6-3", true, "Tênis", null, null, null, "@nota", null, null, null, null)
        ]);
        Assert.Contains("'=1+1", csv);
        Assert.Contains("'@nota", csv);

        var bytes = MatchExchange.ToXlsx([["=HYPERLINK(\"http://x\")"]]);
        var read = MatchExchange.ReadTable("partidas.xlsx", bytes);
        Assert.Equal("'=HYPERLINK(\"http://x\")", read[0][0]);
    }

    [Fact]
    public void Xlsx_reader_rejects_non_zip_content()
    {
        var error = Assert.Throws<InvalidDataException>(() => MatchExchange.ReadTable("partidas.xlsx", "nao-e-xlsx"u8.ToArray()));
        Assert.Contains("XLSX", error.Message);
    }

    private static ControllerContext Context(Guid userId)
    {
        var identity = new ClaimsIdentity([new Claim(ClaimTypes.NameIdentifier, userId.ToString())], "test");
        return new ControllerContext
        {
            HttpContext = new DefaultHttpContext { User = new ClaimsPrincipal(identity) }
        };
    }

    private static async Task<AppDbContext> CreateDbAsync(string name)
    {
        var options = new DbContextOptionsBuilder<AppDbContext>()
            .UseSqlite($"Data Source={name};Mode=Memory;Cache=Shared")
            .Options;
        var db = new AppDbContext(options);
        await db.Database.OpenConnectionAsync();
        await db.Database.EnsureCreatedAsync();
        return db;
    }
}
