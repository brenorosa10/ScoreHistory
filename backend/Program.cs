using System.Net;
using System.Security.Claims;
using System.Text;
using System.Threading.RateLimiting;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.HttpOverrides;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.EntityFrameworkCore;
using Microsoft.IdentityModel.Tokens;
using ScoreHistory.Api.Auth;
using ScoreHistory.Api.Data;
using ScoreHistory.Api.Services;

var builder = WebApplication.CreateBuilder(args);

var listenPort = Environment.GetEnvironmentVariable("PORT");
if (!string.IsNullOrWhiteSpace(listenPort))
{
    builder.WebHost.UseUrls($"http://+:{listenPort}");
}

builder.Configuration.AddJsonFile("appsettings.Local.json", optional: true, reloadOnChange: true);

builder.Services.AddControllers();
builder.Services.AddOpenApi();

var connectionString = NormalizePostgres(builder.Configuration.GetConnectionString("Default"));
if (string.IsNullOrWhiteSpace(connectionString))
{
    throw new InvalidOperationException(
        "ConnectionStrings:Default is missing. Copy backend/appsettings.Local.json with the Supabase URI.");
}

builder.Services.AddDbContext<AppDbContext>(options => options.UseNpgsql(connectionString));
builder.Services.AddScoped<UserStore>();
builder.Services.AddSingleton<JwtTokenService>();
builder.Services.AddSingleton(new ForgotPasswordLimiter());
builder.Services.AddSingleton<EmailRateLimiter>();
builder.Services.Configure<ForwardedHeadersOptions>(options =>
{
    options.ForwardedHeaders = ForwardedHeaders.XForwardedFor | ForwardedHeaders.XForwardedProto;
    options.ForwardLimit = 1;
    options.KnownIPNetworks.Clear();
    options.KnownProxies.Clear();
    options.KnownProxies.Add(IPAddress.Loopback);
    options.KnownProxies.Add(IPAddress.IPv6Loopback);
    options.KnownIPNetworks.Add(new System.Net.IPNetwork(IPAddress.Parse("10.0.0.0"), 8));
    options.KnownIPNetworks.Add(new System.Net.IPNetwork(IPAddress.Parse("172.16.0.0"), 12));
    options.KnownIPNetworks.Add(new System.Net.IPNetwork(IPAddress.Parse("192.168.0.0"), 16));
});
builder.Services.AddRateLimiter(options =>
{
    options.RejectionStatusCode = StatusCodes.Status429TooManyRequests;
    options.OnRejected = async (context, token) =>
    {
        context.HttpContext.Response.StatusCode = StatusCodes.Status429TooManyRequests;
        context.HttpContext.Response.ContentType = "application/json";
        await context.HttpContext.Response.WriteAsJsonAsync(
            new { message = "Muitas tentativas. Tente novamente em alguns minutos." },
            token);
    };
    options.AddPolicy("sensitive", httpContext =>
        RateLimitPartition.GetFixedWindowLimiter(
            httpContext.Connection.RemoteIpAddress?.ToString() ?? "unknown",
            _ => new FixedWindowRateLimiterOptions
            {
                PermitLimit = 20,
                Window = TimeSpan.FromMinutes(15),
                QueueLimit = 0
            }));
});
var smtp = builder.Configuration.GetSection(SmtpOptions.SectionName).Get<SmtpOptions>() ?? new SmtpOptions();
builder.Services.AddSingleton(smtp);
builder.Services.AddSingleton<IEmailSender, SmtpEmailSender>();

var jwtSection = builder.Configuration.GetSection(JwtOptions.SectionName);
builder.Services.Configure<JwtOptions>(jwtSection);
var jwt = jwtSection.Get<JwtOptions>()
    ?? throw new InvalidOperationException("Jwt configuration is missing.");

if (string.IsNullOrWhiteSpace(jwt.Key) || Encoding.UTF8.GetByteCount(jwt.Key) < 32)
{
    throw new InvalidOperationException("Jwt:Key must be at least 32 bytes. Set Jwt__Key.");
}

builder.Services
    .AddAuthentication(JwtBearerDefaults.AuthenticationScheme)
    .AddJwtBearer(options =>
    {
        options.TokenValidationParameters = new TokenValidationParameters
        {
            ValidateIssuer = true,
            ValidateAudience = true,
            ValidateIssuerSigningKey = true,
            ValidateLifetime = true,
            ValidIssuer = jwt.Issuer,
            ValidAudience = jwt.Audience,
            IssuerSigningKey = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(jwt.Key)),
            ClockSkew = TimeSpan.FromMinutes(1)
        };
        options.Events = new JwtBearerEvents
        {
            OnTokenValidated = async context =>
            {
                var id = context.Principal?.FindFirstValue(ClaimTypes.NameIdentifier)
                    ?? context.Principal?.FindFirstValue("sub");
                var version = context.Principal?.FindFirstValue("tv");
                if (id is null || !Guid.TryParse(id, out var userId) || version is null)
                {
                    context.Fail("Token revogado.");
                    return;
                }

                var db = context.HttpContext.RequestServices.GetRequiredService<AppDbContext>();
                var user = await db.Users.AsNoTracking().FirstOrDefaultAsync(item => item.Id == userId);
                if (user is null || user.TokenVersion.ToString() != version)
                {
                    context.Fail("Token revogado.");
                }
            }
        };
    });

builder.Services.AddAuthorization();

builder.Services.AddCors(options =>
{
    var origins = builder.Configuration["Cors:Origins"]
        ?.Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries)
        ?? ["http://localhost:5173"];

    options.AddPolicy("frontend", policy =>
        policy.WithOrigins(origins)
            .AllowAnyHeader()
            .AllowAnyMethod());
});

var app = builder.Build();

app.MapGet("/api/health", () => Results.Ok(new { ok = true }));

app.Lifetime.ApplicationStarted.Register(() =>
{
    _ = EnsureSchemaAsync(app.Services, app.Environment, app.Configuration);
});

if (app.Environment.IsDevelopment())
{
    app.MapOpenApi();
}

app.UseForwardedHeaders();
app.Use(async (context, next) =>
{
    context.Response.Headers["Content-Security-Policy"] = "default-src 'none'; frame-ancestors 'none'; base-uri 'none'";
    context.Response.Headers["Strict-Transport-Security"] = "max-age=31536000; includeSubDomains";
    context.Response.Headers["X-Frame-Options"] = "DENY";
    context.Response.Headers["X-Content-Type-Options"] = "nosniff";
    context.Response.Headers["Referrer-Policy"] = "strict-origin-when-cross-origin";
    context.Response.Headers["Permissions-Policy"] = "camera=(), microphone=(), geolocation=(), payment=()";
    await next();
});
app.UseCors("frontend");

if (!app.Environment.IsDevelopment() && string.IsNullOrEmpty(Environment.GetEnvironmentVariable("PORT")))
{
    app.UseHttpsRedirection();
}

app.UseAuthentication();
app.UseAuthorization();
app.UseRateLimiter();
app.MapControllers();

app.Run();

static string? NormalizePostgres(string? connectionString)
{
    if (string.IsNullOrWhiteSpace(connectionString))
    {
        return connectionString;
    }

    var trimmed = connectionString.Trim().Trim('"').Trim('\'');
    var isUri = trimmed.StartsWith("postgres://", StringComparison.OrdinalIgnoreCase)
        || trimmed.StartsWith("postgresql://", StringComparison.OrdinalIgnoreCase);
    if (isUri && trimmed.IndexOf("sslmode=", StringComparison.OrdinalIgnoreCase) < 0)
    {
        trimmed += trimmed.Contains('?') ? "&sslmode=require" : "?sslmode=require";
    }

    return trimmed;
}

static async Task EnsureSchemaAsync(IServiceProvider services, IHostEnvironment environment, IConfiguration configuration)
{
    try
    {
        await using var scope = services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        await db.Database.ExecuteSqlRawAsync(
            """
            CREATE TABLE IF NOT EXISTS users (
                "Id" uuid NOT NULL,
                "Email" character varying(256) NOT NULL,
                "Name" character varying(256),
                "PasswordHash" text NOT NULL,
                CONSTRAINT "PK_users" PRIMARY KEY ("Id")
            );
            CREATE UNIQUE INDEX IF NOT EXISTS "IX_users_Email" ON users ("Email");

            CREATE TABLE IF NOT EXISTS opponents (
                "Id" uuid NOT NULL,
                "UserId" uuid NOT NULL,
                "Name" character varying(256) NOT NULL,
                "Class" character varying(32),
                "Strengths" text,
                "Weaknesses" text,
                "Notes" text,
                "Handedness" character varying(16) NOT NULL,
                CONSTRAINT "PK_opponents" PRIMARY KEY ("Id"),
                CONSTRAINT "FK_opponents_users_UserId" FOREIGN KEY ("UserId") REFERENCES users ("Id") ON DELETE CASCADE
            );
            CREATE INDEX IF NOT EXISTS "IX_opponents_UserId" ON opponents ("UserId");

            CREATE TABLE IF NOT EXISTS matches (
                "Id" uuid NOT NULL,
                "UserId" uuid NOT NULL,
                "OpponentId" uuid NOT NULL,
                "PlayedAt" timestamp with time zone NOT NULL,
                "Score" character varying(64) NOT NULL,
                "Won" boolean,
                "CourtType" character varying(32) NOT NULL,
                "Notes" text,
                "Strengths" text,
                "Weaknesses" text,
                "OpponentStrengths" text,
                "OpponentWeaknesses" text,
                CONSTRAINT "PK_matches" PRIMARY KEY ("Id"),
                CONSTRAINT "FK_matches_users_UserId" FOREIGN KEY ("UserId") REFERENCES users ("Id") ON DELETE CASCADE,
                CONSTRAINT "FK_matches_opponents_OpponentId" FOREIGN KEY ("OpponentId") REFERENCES opponents ("Id") ON DELETE RESTRICT
            );
            CREATE INDEX IF NOT EXISTS "IX_matches_UserId" ON matches ("UserId");
            CREATE INDEX IF NOT EXISTS "IX_matches_OpponentId" ON matches ("OpponentId");

            CREATE TABLE IF NOT EXISTS rackets (
                "Id" uuid NOT NULL,
                "UserId" uuid NOT NULL,
                "Name" character varying(256) NOT NULL,
                "Sport" character varying(32) NOT NULL DEFAULT 'Tênis',
                "StringName" character varying(256),
                "TensionLb" numeric(5,1),
                "Grip" character varying(256),
                "Notes" text,
                "FrameColor" character varying(7) NOT NULL DEFAULT '#1f2937',
                "StringColor" character varying(7) NOT NULL DEFAULT '#e5e7eb',
                "GripColor" character varying(7) NOT NULL DEFAULT '#44403c',
                CONSTRAINT "PK_rackets" PRIMARY KEY ("Id"),
                CONSTRAINT "FK_rackets_users_UserId" FOREIGN KEY ("UserId") REFERENCES users ("Id") ON DELETE CASCADE
            );
            CREATE INDEX IF NOT EXISTS "IX_rackets_UserId" ON rackets ("UserId");

            CREATE TABLE IF NOT EXISTS racket_services (
                "Id" uuid NOT NULL,
                "RacketId" uuid NOT NULL,
                "Kind" character varying(32) NOT NULL,
                "ChangedAt" timestamp with time zone NOT NULL,
                "Detail" character varying(256),
                "TensionLb" numeric(5,1),
                CONSTRAINT "PK_racket_services" PRIMARY KEY ("Id"),
                CONSTRAINT "FK_racket_services_rackets_RacketId" FOREIGN KEY ("RacketId") REFERENCES rackets ("Id") ON DELETE CASCADE
            );
            CREATE INDEX IF NOT EXISTS "IX_racket_services_RacketId" ON racket_services ("RacketId");

            CREATE TABLE IF NOT EXISTS user_finance (
                "UserId" uuid NOT NULL,
                "LessonPrice" numeric(10,2),
                "ClubPrice" numeric(10,2),
                "BallCanPrice" numeric(10,2),
                "StringPrice" numeric(10,2),
                "OvergripPrice" numeric(10,2),
                "CushionGripPrice" numeric(10,2),
                "BallName" character varying(256),
                "LastBallCanOpenedAt" timestamp with time zone,
                CONSTRAINT "PK_user_finance" PRIMARY KEY ("UserId"),
                CONSTRAINT "FK_user_finance_users_UserId" FOREIGN KEY ("UserId") REFERENCES users ("Id") ON DELETE CASCADE
            );

            ALTER TABLE rackets ADD COLUMN IF NOT EXISTS "FrameColor" character varying(7) NOT NULL DEFAULT '#1f2937';
            ALTER TABLE rackets ADD COLUMN IF NOT EXISTS "StringColor" character varying(7) NOT NULL DEFAULT '#e5e7eb';
            ALTER TABLE rackets ADD COLUMN IF NOT EXISTS "GripColor" character varying(7) NOT NULL DEFAULT '#44403c';
            ALTER TABLE opponents ADD COLUMN IF NOT EXISTS "Class" character varying(32);
            ALTER TABLE matches ALTER COLUMN "Won" DROP NOT NULL;
            ALTER TABLE rackets ADD COLUMN IF NOT EXISTS "PurchasePrice" numeric(10,2);
            ALTER TABLE rackets ADD COLUMN IF NOT EXISTS "Sport" character varying(32) NOT NULL DEFAULT 'Tênis';
            ALTER TABLE users ADD COLUMN IF NOT EXISTS "Sports" character varying(64) NOT NULL DEFAULT ',Tênis,';
            ALTER TABLE users ADD COLUMN IF NOT EXISTS "SportsConfirmed" boolean NOT NULL DEFAULT true;
            UPDATE users SET "Sports" = ',Tênis,' WHERE "Sports" IS NULL OR btrim("Sports") = '';
            ALTER TABLE opponents ADD COLUMN IF NOT EXISTS "Sports" character varying(64) NOT NULL DEFAULT ',Tênis,';
            ALTER TABLE matches ADD COLUMN IF NOT EXISTS "Sport" character varying(32) NOT NULL DEFAULT 'Tênis';
            ALTER TABLE matches ADD COLUMN IF NOT EXISTS "PartnerName" character varying(120);
            ALTER TABLE matches ADD COLUMN IF NOT EXISTS "SecondOpponentName" character varying(120);
            ALTER TABLE matches ADD COLUMN IF NOT EXISTS "PartnerId" uuid;
            ALTER TABLE matches ADD COLUMN IF NOT EXISTS "SecondOpponentId" uuid;
            ALTER TABLE matches ADD COLUMN IF NOT EXISTS "RacketId" uuid;
            CREATE INDEX IF NOT EXISTS "IX_matches_PartnerId" ON matches ("PartnerId");
            CREATE INDEX IF NOT EXISTS "IX_matches_SecondOpponentId" ON matches ("SecondOpponentId");
            CREATE INDEX IF NOT EXISTS "IX_matches_RacketId" ON matches ("RacketId");
            ALTER TABLE matches ADD COLUMN IF NOT EXISTS "Surface" character varying(32);
            ALTER TABLE matches ADD COLUMN IF NOT EXISTS "DurationMinutes" integer;
            ALTER TABLE matches ADD COLUMN IF NOT EXISTS "DistanceKm" numeric(8,2);
            ALTER TABLE matches ADD COLUMN IF NOT EXISTS "Calories" integer;
            ALTER TABLE matches ADD COLUMN IF NOT EXISTS "AvgHeartRate" integer;
            ALTER TABLE matches ADD COLUMN IF NOT EXISTS "MatchType" character varying(16) NOT NULL DEFAULT 'singles';
            UPDATE matches SET "MatchType" = 'singles' WHERE "MatchType" IS NULL OR "MatchType" = '';

            CREATE TABLE IF NOT EXISTS goals (
                "Id" uuid NOT NULL,
                "UserId" uuid NOT NULL,
                "Title" character varying(120) NOT NULL,
                "Metric" character varying(16) NOT NULL,
                "Target" integer NOT NULL,
                "Period" character varying(16) NOT NULL,
                "CreatedAt" timestamp with time zone NOT NULL,
                CONSTRAINT "PK_goals" PRIMARY KEY ("Id"),
                CONSTRAINT "FK_goals_users_UserId" FOREIGN KEY ("UserId") REFERENCES users ("Id") ON DELETE CASCADE
            );
            CREATE INDEX IF NOT EXISTS "IX_goals_UserId" ON goals ("UserId");

            CREATE TABLE IF NOT EXISTS ball_cans (
                "Id" uuid NOT NULL,
                "UserId" uuid NOT NULL,
                "Name" character varying(256),
                "CanPrice" numeric(10,2),
                "LastOpenedAt" timestamp with time zone,
                "SortOrder" integer NOT NULL DEFAULT 0,
                CONSTRAINT "PK_ball_cans" PRIMARY KEY ("Id"),
                CONSTRAINT "FK_ball_cans_users_UserId" FOREIGN KEY ("UserId") REFERENCES users ("Id") ON DELETE CASCADE
            );
            CREATE INDEX IF NOT EXISTS "IX_ball_cans_UserId" ON ball_cans ("UserId");

            CREATE TABLE IF NOT EXISTS ball_openings (
                "Id" uuid NOT NULL,
                "UserId" uuid NOT NULL,
                "BallCanId" uuid NOT NULL,
                "OpenedAt" timestamp with time zone NOT NULL,
                CONSTRAINT "PK_ball_openings" PRIMARY KEY ("Id"),
                CONSTRAINT "FK_ball_openings_users_UserId" FOREIGN KEY ("UserId") REFERENCES users ("Id") ON DELETE CASCADE,
                CONSTRAINT "FK_ball_openings_ball_cans_BallCanId" FOREIGN KEY ("BallCanId") REFERENCES ball_cans ("Id") ON DELETE CASCADE
            );
            CREATE INDEX IF NOT EXISTS "IX_ball_openings_UserId" ON ball_openings ("UserId");
            CREATE INDEX IF NOT EXISTS "IX_ball_openings_BallCanId" ON ball_openings ("BallCanId");

            CREATE TABLE IF NOT EXISTS expenses (
                "Id" uuid NOT NULL,
                "UserId" uuid NOT NULL,
                "OccurredAt" timestamp with time zone NOT NULL,
                "Category" character varying(32) NOT NULL,
                "Amount" numeric(10,2) NOT NULL,
                "RacketId" uuid,
                "BallCanId" uuid,
                "RacketServiceId" uuid,
                "BallOpeningId" uuid,
                "Note" character varying(256),
                CONSTRAINT "PK_expenses" PRIMARY KEY ("Id"),
                CONSTRAINT "FK_expenses_users_UserId" FOREIGN KEY ("UserId") REFERENCES users ("Id") ON DELETE CASCADE,
                CONSTRAINT "FK_expenses_rackets_RacketId" FOREIGN KEY ("RacketId") REFERENCES rackets ("Id") ON DELETE SET NULL,
                CONSTRAINT "FK_expenses_ball_cans_BallCanId" FOREIGN KEY ("BallCanId") REFERENCES ball_cans ("Id") ON DELETE SET NULL,
                CONSTRAINT "FK_expenses_racket_services_RacketServiceId" FOREIGN KEY ("RacketServiceId") REFERENCES racket_services ("Id") ON DELETE SET NULL,
                CONSTRAINT "FK_expenses_ball_openings_BallOpeningId" FOREIGN KEY ("BallOpeningId") REFERENCES ball_openings ("Id") ON DELETE SET NULL
            );
            CREATE INDEX IF NOT EXISTS "IX_expenses_UserId" ON expenses ("UserId");
            CREATE UNIQUE INDEX IF NOT EXISTS "IX_expenses_RacketServiceId" ON expenses ("RacketServiceId") WHERE "RacketServiceId" IS NOT NULL;
            CREATE UNIQUE INDEX IF NOT EXISTS "IX_expenses_BallOpeningId" ON expenses ("BallOpeningId") WHERE "BallOpeningId" IS NOT NULL;

            ALTER TABLE matches ADD COLUMN IF NOT EXISTS "ClientRequestId" uuid;
            CREATE UNIQUE INDEX IF NOT EXISTS "IX_matches_User_ClientRequestId"
                ON matches ("UserId", "ClientRequestId") WHERE "ClientRequestId" IS NOT NULL;

            CREATE TABLE IF NOT EXISTS password_reset_tokens (
                "Id" uuid NOT NULL,
                "UserId" uuid NOT NULL,
                "TokenHash" character varying(64) NOT NULL,
                "ExpiresAtUtc" timestamp with time zone NOT NULL,
                "UsedAtUtc" timestamp with time zone,
                "CreatedAtUtc" timestamp with time zone NOT NULL,
                CONSTRAINT "PK_password_reset_tokens" PRIMARY KEY ("Id"),
                CONSTRAINT "FK_password_reset_tokens_users_UserId" FOREIGN KEY ("UserId") REFERENCES users ("Id") ON DELETE CASCADE
            );
            CREATE UNIQUE INDEX IF NOT EXISTS "IX_password_reset_tokens_TokenHash" ON password_reset_tokens ("TokenHash");

            CREATE TABLE IF NOT EXISTS recurring_bills (
                "Id" uuid NOT NULL,
                "UserId" uuid NOT NULL,
                "Label" character varying(120) NOT NULL,
                "Category" character varying(32) NOT NULL,
                "Amount" numeric(10,2) NOT NULL,
                "DueDay" integer NOT NULL,
                "Active" boolean NOT NULL DEFAULT true,
                "LastPaidYear" integer,
                "LastPaidMonth" integer,
                CONSTRAINT "PK_recurring_bills" PRIMARY KEY ("Id"),
                CONSTRAINT "FK_recurring_bills_users_UserId" FOREIGN KEY ("UserId") REFERENCES users ("Id") ON DELETE CASCADE
            );
            CREATE INDEX IF NOT EXISTS "IX_recurring_bills_UserId" ON recurring_bills ("UserId");

            ALTER TABLE opponents ADD COLUMN IF NOT EXISTS "LinkedUserId" uuid;
            CREATE UNIQUE INDEX IF NOT EXISTS "IX_opponents_User_LinkedUser"
                ON opponents ("UserId", "LinkedUserId") WHERE "LinkedUserId" IS NOT NULL;

            ALTER TABLE matches ADD COLUMN IF NOT EXISTS "LinkedMatchId" uuid;
            ALTER TABLE matches ADD COLUMN IF NOT EXISTS "ConfirmationStatus" character varying(16);
            ALTER TABLE matches ADD COLUMN IF NOT EXISTS "ConfirmationNote" character varying(500);
            ALTER TABLE matches ADD COLUMN IF NOT EXISTS "AwaitingUserId" uuid;
            ALTER TABLE matches ADD COLUMN IF NOT EXISTS "TournamentId" uuid;
            ALTER TABLE matches ADD COLUMN IF NOT EXISTS "TournamentName" character varying(120);

            CREATE TABLE IF NOT EXISTS opponent_invites (
                "Id" uuid NOT NULL,
                "OpponentId" uuid NOT NULL,
                "InviterUserId" uuid NOT NULL,
                "TokenHash" character varying(64) NOT NULL,
                "ExpiresAtUtc" timestamp with time zone NOT NULL,
                "RevokedAtUtc" timestamp with time zone,
                "CreatedAtUtc" timestamp with time zone NOT NULL,
                CONSTRAINT "PK_opponent_invites" PRIMARY KEY ("Id")
            );
            CREATE UNIQUE INDEX IF NOT EXISTS "IX_opponent_invites_TokenHash" ON opponent_invites ("TokenHash");

            CREATE TABLE IF NOT EXISTS tournaments (
                "Id" uuid NOT NULL,
                "OwnerUserId" uuid NOT NULL,
                "Name" character varying(120) NOT NULL,
                "Sport" character varying(32),
                "Surface" character varying(32),
                "StartsOn" date,
                "EndsOn" date,
                "Format" character varying(16) NOT NULL,
                "BestOf" integer,
                "Status" character varying(16) NOT NULL,
                "ChampionName" character varying(120),
                "CreatedAtUtc" timestamp with time zone NOT NULL,
                CONSTRAINT "PK_tournaments" PRIMARY KEY ("Id")
            );
            CREATE INDEX IF NOT EXISTS "IX_tournaments_OwnerUserId" ON tournaments ("OwnerUserId");

            CREATE TABLE IF NOT EXISTS tournament_participants (
                "Id" uuid NOT NULL,
                "TournamentId" uuid NOT NULL,
                "Name" character varying(120) NOT NULL,
                "OpponentId" uuid,
                "LinkedUserId" uuid,
                "IsOwner" boolean NOT NULL,
                "Seed" integer NOT NULL,
                CONSTRAINT "PK_tournament_participants" PRIMARY KEY ("Id"),
                CONSTRAINT "FK_tournament_participants_tournaments" FOREIGN KEY ("TournamentId") REFERENCES tournaments ("Id") ON DELETE CASCADE
            );
            CREATE INDEX IF NOT EXISTS "IX_tournament_participants_TournamentId" ON tournament_participants ("TournamentId");

            CREATE TABLE IF NOT EXISTS tournament_matches (
                "Id" uuid NOT NULL,
                "TournamentId" uuid NOT NULL,
                "Round" integer NOT NULL,
                "Slot" integer NOT NULL,
                "RoundLabel" character varying(32) NOT NULL,
                "ParticipantAId" uuid,
                "ParticipantBId" uuid,
                "WinnerParticipantId" uuid,
                "Score" character varying(64),
                "Bye" boolean NOT NULL,
                "HistoryMatchId" uuid,
                CONSTRAINT "PK_tournament_matches" PRIMARY KEY ("Id"),
                CONSTRAINT "FK_tournament_matches_tournaments" FOREIGN KEY ("TournamentId") REFERENCES tournaments ("Id") ON DELETE CASCADE
            );
            CREATE INDEX IF NOT EXISTS "IX_tournament_matches_TournamentId" ON tournament_matches ("TournamentId");

            CREATE TABLE IF NOT EXISTS tournament_categories (
                "Id" uuid NOT NULL,
                "TournamentId" uuid NOT NULL,
                "Name" character varying(80) NOT NULL,
                "Format" character varying(16) NOT NULL,
                "BestOf" integer,
                "Status" character varying(16) NOT NULL,
                "ChampionName" character varying(120),
                "SortOrder" integer NOT NULL,
                CONSTRAINT "PK_tournament_categories" PRIMARY KEY ("Id"),
                CONSTRAINT "FK_tournament_categories_tournaments" FOREIGN KEY ("TournamentId") REFERENCES tournaments ("Id") ON DELETE CASCADE
            );
            CREATE INDEX IF NOT EXISTS "IX_tournament_categories_TournamentId" ON tournament_categories ("TournamentId");

            CREATE TABLE IF NOT EXISTS tournament_people (
                "Id" uuid NOT NULL,
                "UserId" uuid NOT NULL,
                "Name" character varying(120) NOT NULL,
                CONSTRAINT "PK_tournament_people" PRIMARY KEY ("Id")
            );
            CREATE INDEX IF NOT EXISTS "IX_tournament_people_UserId" ON tournament_people ("UserId");

            ALTER TABLE tournament_participants ADD COLUMN IF NOT EXISTS "CategoryId" uuid;
            ALTER TABLE tournament_participants ADD COLUMN IF NOT EXISTS "PersonId" uuid;
            ALTER TABLE tournament_matches ADD COLUMN IF NOT EXISTS "CategoryId" uuid;

            INSERT INTO tournament_categories ("Id", "TournamentId", "Name", "Format", "BestOf", "Status", "ChampionName", "SortOrder")
            SELECT gen_random_uuid(), t."Id", 'Geral', t."Format", t."BestOf", t."Status", t."ChampionName", 0
            FROM tournaments t
            WHERE NOT EXISTS (
                SELECT 1 FROM tournament_categories c WHERE c."TournamentId" = t."Id"
            );

            UPDATE tournament_participants p
            SET "CategoryId" = c."Id"
            FROM tournament_categories c
            WHERE p."CategoryId" IS NULL AND c."TournamentId" = p."TournamentId" AND c."SortOrder" = 0;

            UPDATE tournament_matches m
            SET "CategoryId" = c."Id"
            FROM tournament_categories c
            WHERE m."CategoryId" IS NULL AND c."TournamentId" = m."TournamentId" AND c."SortOrder" = 0;

            ALTER TABLE tournament_participants ADD COLUMN IF NOT EXISTS "Withdrawn" boolean NOT NULL DEFAULT false;
            ALTER TABLE tournament_participants ADD COLUMN IF NOT EXISTS "WithdrawalMode" character varying(16);
            ALTER TABLE tournament_matches ADD COLUMN IF NOT EXISTS "Walkover" boolean NOT NULL DEFAULT false;
            ALTER TABLE tournament_matches ADD COLUMN IF NOT EXISTS "Voided" boolean NOT NULL DEFAULT false;
            ALTER TABLE tournaments ADD COLUMN IF NOT EXISTS "PublicToken" character varying(64);
            ALTER TABLE tournaments ADD COLUMN IF NOT EXISTS "CircuitId" uuid;
            ALTER TABLE tournaments ADD COLUMN IF NOT EXISTS "StageOrder" integer NOT NULL DEFAULT 0;
            ALTER TABLE tournament_categories ADD COLUMN IF NOT EXISTS "GroupCount" integer NOT NULL DEFAULT 1;
            ALTER TABLE tournament_categories ADD COLUMN IF NOT EXISTS "QualifyCount" integer NOT NULL DEFAULT 1;
            ALTER TABLE tournament_categories ADD COLUMN IF NOT EXISTS "SuperTiebreak" boolean NOT NULL DEFAULT false;
            ALTER TABLE tournament_participants ADD COLUMN IF NOT EXISTS "GroupIndex" integer;
            ALTER TABLE tournament_matches ADD COLUMN IF NOT EXISTS "GameNumber" integer;
            ALTER TABLE tournament_matches ADD COLUMN IF NOT EXISTS "ScheduledOn" date;
            ALTER TABLE tournament_matches ADD COLUMN IF NOT EXISTS "StartTime" character varying(8);
            ALTER TABLE tournament_matches ADD COLUMN IF NOT EXISTS "Court" character varying(40);
            ALTER TABLE tournament_matches ADD COLUMN IF NOT EXISTS "Phase" character varying(16) NOT NULL DEFAULT 'main';
            CREATE UNIQUE INDEX IF NOT EXISTS "IX_tournaments_PublicToken" ON tournaments ("PublicToken") WHERE "PublicToken" IS NOT NULL;
            ALTER TABLE users ADD COLUMN IF NOT EXISTS "TokenVersion" integer NOT NULL DEFAULT 0;
            UPDATE users SET "Email" = lower("Email")
            WHERE "Email" <> lower("Email")
              AND NOT EXISTS (
                SELECT 1 FROM users other
                WHERE other."Id" <> users."Id" AND lower(other."Email") = lower(users."Email")
              );

            CREATE TABLE IF NOT EXISTS circuits (
                "Id" uuid NOT NULL,
                "UserId" uuid NOT NULL,
                "Name" character varying(120) NOT NULL,
                "PointsJson" character varying(500) NOT NULL,
                CONSTRAINT "PK_circuits" PRIMARY KEY ("Id")
            );
            CREATE INDEX IF NOT EXISTS "IX_circuits_UserId" ON circuits ("UserId");

            INSERT INTO ball_cans ("Id", "UserId", "Name", "CanPrice", "LastOpenedAt", "SortOrder")
            SELECT gen_random_uuid(), finance."UserId", finance."BallName", finance."BallCanPrice", finance."LastBallCanOpenedAt", 0
            FROM user_finance finance
            WHERE (finance."BallName" IS NOT NULL OR finance."BallCanPrice" IS NOT NULL OR finance."LastBallCanOpenedAt" IS NOT NULL)
              AND NOT EXISTS (
                  SELECT 1 FROM ball_cans existing WHERE existing."UserId" = finance."UserId"
              );

            """);
        await db.Database.ExecuteSqlRawAsync(LedgerBackfill.Sql);
        var tournaments = await db.Tournaments.Where(item => item.PublicToken != null).ToListAsync();
        foreach (var tournament in tournaments)
        {
            if (tournament.PublicToken is { Length: not 64 })
            {
                tournament.PublicToken = TokenHash.Sha256(tournament.PublicToken);
            }
        }

        await db.SaveChangesAsync();
        await DemoAccount.ApplyAsync(
            scope.ServiceProvider.GetRequiredService<UserStore>(),
            environment.IsDevelopment(),
            configuration["Demo:Password"]);
    }
    catch (Exception ex)
    {
        Console.Error.WriteLine($"Database startup failed: {ex}");
    }
}
