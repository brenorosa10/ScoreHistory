using Microsoft.EntityFrameworkCore;
using ScoreHistory.Api.Models;

namespace ScoreHistory.Api.Data;

public sealed class AppDbContext(DbContextOptions<AppDbContext> options) : DbContext(options)
{
    public DbSet<User> Users => Set<User>();
    public DbSet<Opponent> Opponents => Set<Opponent>();
    public DbSet<Match> Matches => Set<Match>();
    public DbSet<Racket> Rackets => Set<Racket>();
    public DbSet<RacketService> RacketServices => Set<RacketService>();
    public DbSet<UserFinance> UserFinances => Set<UserFinance>();
    public DbSet<BallCan> BallCans => Set<BallCan>();
    public DbSet<BallOpening> BallOpenings => Set<BallOpening>();
    public DbSet<Expense> Expenses => Set<Expense>();
    public DbSet<PasswordResetToken> PasswordResetTokens => Set<PasswordResetToken>();
    public DbSet<RecurringBill> RecurringBills => Set<RecurringBill>();
    public DbSet<Goal> Goals => Set<Goal>();
    public DbSet<OpponentInvite> OpponentInvites => Set<OpponentInvite>();
    public DbSet<Tournament> Tournaments => Set<Tournament>();
    public DbSet<TournamentCategory> TournamentCategories => Set<TournamentCategory>();
    public DbSet<TournamentPerson> TournamentPeople => Set<TournamentPerson>();
    public DbSet<Circuit> Circuits => Set<Circuit>();
    public DbSet<TournamentParticipant> TournamentParticipants => Set<TournamentParticipant>();
    public DbSet<TournamentMatch> TournamentMatches => Set<TournamentMatch>();

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        modelBuilder.Entity<User>(entity =>
        {
            entity.ToTable("users");
            entity.HasKey(user => user.Id);
            entity.HasIndex(user => user.Email).IsUnique();
            entity.Property(user => user.Email).HasMaxLength(256).IsRequired();
            entity.Property(user => user.Name).HasMaxLength(256);
            entity.Property(user => user.PasswordHash).IsRequired();
            entity.Property(user => user.Sports).HasMaxLength(64);
            entity.Property(user => user.TokenVersion).HasDefaultValue(0);
        });

        modelBuilder.Entity<Opponent>(entity =>
        {
            entity.ToTable("opponents");
            entity.HasKey(opponent => opponent.Id);
            entity.HasIndex(opponent => opponent.UserId);
            entity.Property(opponent => opponent.Name).HasMaxLength(256).IsRequired();
            entity.Property(opponent => opponent.Class).HasMaxLength(32);
            entity.Property(opponent => opponent.Handedness).HasMaxLength(16).IsRequired();
            entity.Property(opponent => opponent.Sports).HasMaxLength(64).IsRequired();
            entity.HasIndex(opponent => new { opponent.UserId, opponent.LinkedUserId })
                .IsUnique()
                .HasFilter("\"LinkedUserId\" IS NOT NULL");
        });

        modelBuilder.Entity<Match>(entity =>
        {
            entity.ToTable("matches");
            entity.HasKey(match => match.Id);
            entity.HasIndex(match => match.UserId);
            entity.Property(match => match.Score).HasMaxLength(64).IsRequired();
            entity.Property(match => match.CourtType).HasMaxLength(32).IsRequired();
            entity.Property(match => match.Surface).HasMaxLength(32);
            entity.Property(match => match.Sport).HasMaxLength(32).IsRequired();
            entity.Property(match => match.DistanceKm).HasPrecision(8, 2);
            entity.Property(match => match.PartnerName).HasMaxLength(120);
            entity.Property(match => match.ConfirmationStatus).HasMaxLength(16);
            entity.Property(match => match.ConfirmationNote).HasMaxLength(500);
            entity.Property(match => match.TournamentName).HasMaxLength(120);
            entity.Property(match => match.SecondOpponentName).HasMaxLength(120);
            entity.HasIndex(match => new { match.UserId, match.ClientRequestId })
                .IsUnique()
                .HasFilter("\"ClientRequestId\" IS NOT NULL");
            entity.HasOne(match => match.Opponent)
                .WithMany()
                .HasForeignKey(match => match.OpponentId)
                .OnDelete(DeleteBehavior.Restrict);
            entity.HasOne(match => match.Partner)
                .WithMany()
                .HasForeignKey(match => match.PartnerId)
                .OnDelete(DeleteBehavior.SetNull);
            entity.HasOne(match => match.SecondOpponent)
                .WithMany()
                .HasForeignKey(match => match.SecondOpponentId)
                .OnDelete(DeleteBehavior.SetNull);
            entity.HasOne(match => match.Racket)
                .WithMany()
                .HasForeignKey(match => match.RacketId)
                .OnDelete(DeleteBehavior.SetNull);
        });

        modelBuilder.Entity<Racket>(entity =>
        {
            entity.ToTable("rackets");
            entity.HasKey(racket => racket.Id);
            entity.HasIndex(racket => racket.UserId);
            entity.Property(racket => racket.Name).HasMaxLength(256).IsRequired();
            entity.Property(racket => racket.Sport).HasMaxLength(32).IsRequired();
            entity.Property(racket => racket.StringName).HasMaxLength(256);
            entity.Property(racket => racket.TensionLb).HasPrecision(5, 1);
            entity.Property(racket => racket.Grip).HasMaxLength(256);
            entity.Property(racket => racket.PurchasePrice).HasPrecision(10, 2);
            entity.Property(racket => racket.FrameColor).HasMaxLength(7);
            entity.Property(racket => racket.StringColor).HasMaxLength(7);
            entity.Property(racket => racket.GripColor).HasMaxLength(7);
            entity.HasMany(racket => racket.Services)
                .WithOne()
                .HasForeignKey(service => service.RacketId)
                .OnDelete(DeleteBehavior.Cascade);
        });

        modelBuilder.Entity<RacketService>(entity =>
        {
            entity.ToTable("racket_services");
            entity.HasKey(service => service.Id);
            entity.HasIndex(service => service.RacketId);
            entity.Property(service => service.Kind).HasMaxLength(32).IsRequired();
            entity.Property(service => service.Detail).HasMaxLength(256);
            entity.Property(service => service.TensionLb).HasPrecision(5, 1);
        });

        modelBuilder.Entity<OpponentInvite>(entity =>
        {
            entity.ToTable("opponent_invites");
            entity.HasKey(invite => invite.Id);
            entity.Property(invite => invite.TokenHash).HasMaxLength(64).IsRequired();
            entity.HasIndex(invite => invite.TokenHash).IsUnique();
        });

        modelBuilder.Entity<Tournament>(entity =>
        {
            entity.ToTable("tournaments");
            entity.HasKey(item => item.Id);
            entity.Property(item => item.Name).HasMaxLength(120).IsRequired();
            entity.Property(item => item.Format).HasMaxLength(16).IsRequired();
            entity.Property(item => item.Status).HasMaxLength(16).IsRequired();
        });

        modelBuilder.Entity<TournamentCategory>(entity =>
        {
            entity.ToTable("tournament_categories");
            entity.HasKey(item => item.Id);
            entity.Property(item => item.Name).HasMaxLength(80).IsRequired();
            entity.Property(item => item.Format).HasMaxLength(16).IsRequired();
            entity.Property(item => item.Status).HasMaxLength(16).IsRequired();
            entity.HasOne<Tournament>().WithMany().HasForeignKey(item => item.TournamentId).OnDelete(DeleteBehavior.Cascade);
        });

        modelBuilder.Entity<TournamentPerson>(entity =>
        {
            entity.ToTable("tournament_people");
            entity.HasKey(item => item.Id);
            entity.Property(item => item.Name).HasMaxLength(120).IsRequired();
            entity.HasIndex(item => item.UserId);
        });

        modelBuilder.Entity<TournamentParticipant>(entity =>
        {
            entity.ToTable("tournament_participants");
            entity.HasKey(item => item.Id);
            entity.Property(item => item.Name).HasMaxLength(120).IsRequired();
            entity.HasOne<Tournament>()
                .WithMany()
                .HasForeignKey(item => item.TournamentId)
                .OnDelete(DeleteBehavior.Cascade);
        });

        modelBuilder.Entity<TournamentMatch>(entity =>
        {
            entity.ToTable("tournament_matches");
            entity.HasKey(item => item.Id);
            entity.Property(item => item.RoundLabel).HasMaxLength(32).IsRequired();
            entity.Property(item => item.Score).HasMaxLength(64);
            entity.HasOne<Tournament>()
                .WithMany()
                .HasForeignKey(item => item.TournamentId)
                .OnDelete(DeleteBehavior.Cascade);
        });

        modelBuilder.Entity<UserFinance>(entity =>
        {
            entity.ToTable("user_finance");
            entity.HasKey(finance => finance.UserId);
            entity.Property(finance => finance.LessonPrice).HasPrecision(10, 2);
            entity.Property(finance => finance.ClubPrice).HasPrecision(10, 2);
            entity.Property(finance => finance.BallCanPrice).HasPrecision(10, 2);
            entity.Property(finance => finance.StringPrice).HasPrecision(10, 2);
            entity.Property(finance => finance.OvergripPrice).HasPrecision(10, 2);
            entity.Property(finance => finance.CushionGripPrice).HasPrecision(10, 2);
            entity.Property(finance => finance.BallName).HasMaxLength(256);
            entity.HasOne<User>()
                .WithOne()
                .HasForeignKey<UserFinance>(finance => finance.UserId)
                .OnDelete(DeleteBehavior.Cascade);
        });

        modelBuilder.Entity<BallCan>(entity =>
        {
            entity.ToTable("ball_cans");
            entity.HasKey(ball => ball.Id);
            entity.HasIndex(ball => ball.UserId);
            entity.Property(ball => ball.Name).HasMaxLength(256);
            entity.Property(ball => ball.CanPrice).HasPrecision(10, 2);
            entity.HasOne<User>()
                .WithMany()
                .HasForeignKey(ball => ball.UserId)
                .OnDelete(DeleteBehavior.Cascade);
        });

        modelBuilder.Entity<BallOpening>(entity =>
        {
            entity.ToTable("ball_openings");
            entity.HasKey(opening => opening.Id);
            entity.HasIndex(opening => opening.UserId);
            entity.HasIndex(opening => opening.BallCanId);
            entity.HasOne<BallCan>()
                .WithMany()
                .HasForeignKey(opening => opening.BallCanId)
                .OnDelete(DeleteBehavior.Cascade);
            entity.HasOne<User>()
                .WithMany()
                .HasForeignKey(opening => opening.UserId)
                .OnDelete(DeleteBehavior.Cascade);
        });

        modelBuilder.Entity<Expense>(entity =>
        {
            entity.ToTable("expenses");
            entity.HasKey(expense => expense.Id);
            entity.HasIndex(expense => expense.UserId);
            entity.HasIndex(expense => expense.RacketServiceId).IsUnique();
            entity.HasIndex(expense => expense.BallOpeningId).IsUnique();
            entity.Property(expense => expense.Category).HasMaxLength(32).IsRequired();
            entity.Property(expense => expense.Amount).HasPrecision(10, 2);
            entity.Property(expense => expense.Note).HasMaxLength(256);
            entity.HasOne<User>()
                .WithMany()
                .HasForeignKey(expense => expense.UserId)
                .OnDelete(DeleteBehavior.Cascade);
            entity.HasOne<Racket>()
                .WithMany()
                .HasForeignKey(expense => expense.RacketId)
                .OnDelete(DeleteBehavior.SetNull);
            entity.HasOne<BallCan>()
                .WithMany()
                .HasForeignKey(expense => expense.BallCanId)
                .OnDelete(DeleteBehavior.SetNull);
            entity.HasOne<RacketService>()
                .WithMany()
                .HasForeignKey(expense => expense.RacketServiceId)
                .OnDelete(DeleteBehavior.SetNull);
            entity.HasOne<BallOpening>()
                .WithMany()
                .HasForeignKey(expense => expense.BallOpeningId)
                .OnDelete(DeleteBehavior.SetNull);
        });

        modelBuilder.Entity<PasswordResetToken>(entity =>
        {
            entity.ToTable("password_reset_tokens");
            entity.HasKey(token => token.Id);
            entity.HasIndex(token => token.TokenHash).IsUnique();
            entity.Property(token => token.TokenHash).HasMaxLength(64).IsRequired();
            entity.HasOne<User>()
                .WithMany()
                .HasForeignKey(token => token.UserId)
                .OnDelete(DeleteBehavior.Cascade);
        });

        modelBuilder.Entity<RecurringBill>(entity =>
        {
            entity.ToTable("recurring_bills");
            entity.HasKey(bill => bill.Id);
            entity.HasIndex(bill => bill.UserId);
            entity.Property(bill => bill.Label).HasMaxLength(120).IsRequired();
            entity.Property(bill => bill.Category).HasMaxLength(32).IsRequired();
            entity.Property(bill => bill.Amount).HasPrecision(10, 2);
            entity.HasOne<User>()
                .WithMany()
                .HasForeignKey(bill => bill.UserId)
                .OnDelete(DeleteBehavior.Cascade);
        });

        modelBuilder.Entity<Goal>(entity =>
        {
            entity.ToTable("goals");
            entity.HasKey(goal => goal.Id);
            entity.HasIndex(goal => goal.UserId);
            entity.Property(goal => goal.Title).HasMaxLength(120).IsRequired();
            entity.Property(goal => goal.Metric).HasMaxLength(16).IsRequired();
            entity.Property(goal => goal.Period).HasMaxLength(16).IsRequired();
            entity.HasOne<User>()
                .WithMany()
                .HasForeignKey(goal => goal.UserId)
                .OnDelete(DeleteBehavior.Cascade);
        });
    }
}
