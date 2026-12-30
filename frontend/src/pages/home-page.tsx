import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { CalendarDays, ChevronRight, Flame, History, Plus, Trophy, Users } from "lucide-react";
import { BrandMark } from "@/components/brand-mark";
import { EquipmentStatus } from "@/components/equipment-status";
import { RecurringReminders } from "@/components/recurring-bills";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { SportBadge } from "@/components/sport-badge";
import { SportFilter } from "@/components/sport-filter";
import { formatShortDate } from "@/lib/format";
import { courtApplies, sportsOrTennis } from "@/lib/player-sports";
import { resultBadgeClass, resultLabel, resultLetter, resultStripeClass } from "@/lib/match-result";
import { drawCount, recordSummary, WIN_RATE_HINT, winRatePercent } from "@/lib/record";
import { getTournament, listMatches, listTournaments, pendingMatches, type MatchRecord, type TournamentFixture } from "@/lib/api";
import { dashboardSummaryQueryOptions, meQueryOptions } from "@/lib/queries";
import { cn } from "@/lib/utils";

type UpcomingGame = {
  tournamentId: string;
  tournamentName: string;
  opponent: string;
  when: string;
  fixture: TournamentFixture;
};

export function HomePage() {
  const { data: user } = useQuery(meQueryOptions());
  const [sport, setSport] = useState<string | undefined>();
  const { data: summary, isPending } = useQuery(dashboardSummaryQueryOptions(sport));
  const pending = useQuery({ queryKey: ["pending-matches"], queryFn: pendingMatches });
  const recent = useQuery({
    queryKey: ["matches", { page: 1, pageSize: 5, sport: sport ?? "all", home: true }],
    queryFn: () => listMatches({ page: 1, pageSize: 5, sport }),
  });
  const upcoming = useQuery({
    queryKey: ["home-upcoming-games"],
    queryFn: loadUpcomingGames,
    enabled: typeof navigator === "undefined" ? true : navigator.onLine,
  });
  const firstName = user?.name?.trim().split(/\s+/)[0] || "jogador";
  const matches = summary?.matches ?? 0;
  const wins = summary?.wins ?? 0;
  const losses = summary?.losses ?? 0;
  const draws = drawCount(matches, wins, losses, summary?.draws);
  const winRate = winRatePercent(wins, losses);
  const streak = summary?.streakCount ?? 0;
  const recentMatches = recent.data?.items ?? [];

  return (
    <>
      <header className="px-4 pt-5 pb-2 md:px-8 md:pt-8">
        <div className="flex items-center gap-3">
          <BrandMark className="size-11 md:hidden" />
          <div className="min-w-0">
            <p className="text-xs font-semibold tracking-[0.16em] text-primary uppercase">ScoreHistory</p>
            <h1 className="truncate text-2xl font-bold tracking-tight">Olá, {firstName}</h1>
          </div>
        </div>
      </header>

      <main className="grid gap-6 px-4 pt-3 md:px-8">
        {(pending.data?.length ?? 0) > 0 ? (
          <Link to="/historico" className="rounded-2xl border border-warning/40 bg-warning/10 px-4 py-3 text-sm">
            <span className="font-semibold">Confirmações pendentes</span>
            <span className="mt-1 block text-muted-foreground">{pending.data?.length} partida(s) aguardando a sua confirmação.</span>
          </Link>
        ) : null}
        <SportFilter sports={sportsOrTennis(user?.sports)} value={sport} onChange={setSport} />
        {isPending ? (
          <HomeLoading />
        ) : (
          <>
            <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-primary via-primary to-brand/70 p-5 text-primary-foreground shadow-[var(--shadow-card)]">
              <span aria-hidden className="pointer-events-none absolute -top-10 -right-10 size-36 rounded-full bg-white/10" />
              <span aria-hidden className="pointer-events-none absolute -bottom-14 -left-6 size-32 rounded-full bg-black/10" />

              <div className="relative flex items-start justify-between gap-3">
                <div>
                  <p className="text-xs font-medium uppercase tracking-wide opacity-80">Aproveitamento</p>
                  <p className="mt-1 text-5xl font-bold tabular-nums leading-none">{winRate}%</p>
                  <p className="mt-2 text-sm opacity-80">
                    {matches === 0 ? "Registre a primeira partida" : recordSummary(wins, draws, losses)}
                  </p>
                  {matches > 0 ? <p className="mt-1 text-[0.7rem] opacity-70">{WIN_RATE_HINT}</p> : null}
                </div>
                {streak > 0 ? (
                  <span className="flex items-center gap-1 rounded-full bg-white/15 px-2.5 py-1 text-xs font-semibold backdrop-blur">
                    <Flame className="size-3.5" />
                    {streak} {summary?.streakWon ? "seguidas" : "sem vencer"}
                  </span>
                ) : null}
              </div>

              <div className="relative mt-4 h-2 overflow-hidden rounded-full bg-white/20">
                <div className="h-full rounded-full bg-brand transition-[width]" style={{ width: `${Math.min(100, Math.max(0, winRate))}%` }} />
              </div>

              <div className="relative mt-4 grid grid-cols-3 divide-x divide-white/15 rounded-2xl bg-white/10 py-2.5 backdrop-blur">
                <HeroStat label="Partidas" value={matches} />
                <HeroStat label="Vitórias" value={wins} />
                <HeroStat label="Adversários" value={summary?.opponents ?? 0} />
              </div>
              {summary?.bySport && summary.bySport.length > 1 && !sport ? (
                <div className="relative mt-4 grid gap-1 text-xs">
                  {summary.bySport.map((item) => (
                    <p key={item.sport} className="flex justify-between gap-3 opacity-90">
                      <span>{item.sport}</span>
                      <span className="tabular-nums">{item.winRate}% · {item.wins}-{item.losses}</span>
                    </p>
                  ))}
                </div>
              ) : null}
            </section>

            <RecurringReminders compact />

            <section className="grid grid-cols-3 gap-2">
              <QuickAction to="/partidas/nova" icon={Plus} label="Nova partida" primary />
              <QuickAction to="/historico" icon={History} label="Partidas" />
              <QuickAction to="/torneios" icon={Trophy} label="Torneios" />
            </section>

            <section className="grid grid-cols-2 gap-2">
              <Link to="/estatisticas" className="rounded-2xl border bg-card p-4 text-sm font-medium shadow-[var(--shadow-card)]">
                Estatísticas
              </Link>
              <Link to="/metas" className="rounded-2xl border bg-card p-4 text-sm font-medium shadow-[var(--shadow-card)]">
                Metas
              </Link>
            </section>

            <section className="grid gap-3">
              <SectionTitle title="Últimas partidas" to="/historico" />
              {recent.isPending ? (
                <div className="grid gap-2">
                  <Skeleton className="h-20 rounded-2xl" />
                  <Skeleton className="h-20 rounded-2xl" />
                </div>
              ) : recentMatches.length > 0 ? (
                <div className="grid gap-2">
                  {recentMatches.map((match) => (
                    <RecentMatchCard key={match.id} match={match} />
                  ))}
                </div>
              ) : (
                <EmptyCard
                  icon={Trophy}
                  title="Comece seu histórico"
                  description="Suas partidas mais recentes aparecerão aqui."
                  action={
                    <Button asChild size="sm">
                      <Link to="/partidas/nova">Registrar partida</Link>
                    </Button>
                  }
                />
              )}
            </section>

            <section className="grid gap-3">
              <SectionTitle title="Próximos jogos" to="/torneios" />
              {upcoming.isPending ? (
                <Skeleton className="h-20 rounded-2xl" />
              ) : (upcoming.data?.length ?? 0) > 0 ? (
                <div className="grid gap-2">
                  {upcoming.data?.map((game) => (
                    <Link
                      key={`${game.tournamentId}-${game.fixture.id}`}
                      to="/torneios/$tournamentId"
                      params={{ tournamentId: game.tournamentId }}
                      className="flex items-center gap-3 rounded-2xl border bg-card p-4 shadow-[var(--shadow-card)]"
                    >
                      <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-accent text-accent-foreground">
                        <CalendarDays className="size-5" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-medium">{game.opponent}</p>
                        <p className="text-xs text-muted-foreground">
                          {game.tournamentName}
                          {game.when ? ` · ${game.when}` : ""}
                        </p>
                      </div>
                      <ChevronRight className="size-4 text-muted-foreground" />
                    </Link>
                  ))}
                </div>
              ) : (
                <p className="rounded-2xl border border-dashed bg-card/70 px-4 py-5 text-sm text-muted-foreground">
                  Nenhum jogo de torneio marcado por agora.
                </p>
              )}
            </section>

            <EquipmentStatus />

            <Link
              to="/adversarios"
              aria-label="Adversários cadastrados"
              className="flex items-center gap-3 rounded-2xl border bg-card p-4 shadow-[var(--shadow-card)] transition-colors active:bg-accent"
            >
              <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-accent text-accent-foreground">
                <Users className="size-5" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium">Adversários cadastrados</p>
                <p className="text-xs text-muted-foreground">
                  {!summary || summary.opponents === 0
                    ? "Cadastre seu primeiro rival"
                    : `${summary.opponents} ${summary.opponents === 1 ? "perfil" : "perfis"}`}
                </p>
              </div>
              <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
            </Link>
          </>
        )}
      </main>
    </>
  );
}

async function loadUpcomingGames(): Promise<UpcomingGame[]> {
  const tournaments = await listTournaments();
  const active = tournaments.filter((item) => item.status !== "finished").slice(0, 4);
  const details = await Promise.all(active.map((item) => getTournament(item.id)));
  const games: UpcomingGame[] = [];

  for (const tournament of details) {
    for (const category of tournament.categories) {
        const mine = new Set(category.participants.filter((person) => person.isOwner).map((person) => person.id));
      for (const fixture of category.matches) {
        if (fixture.bye || fixture.score || fixture.walkover) {
          continue;
        }
        const involvesMe =
          mine.size === 0 || mine.has(fixture.participantAId ?? "") || mine.has(fixture.participantBId ?? "");
        if (!involvesMe) {
          continue;
        }
        const nameOf = (id?: string | null) => category.participants.find((person) => person.id === id)?.name ?? "A definir";
        const opponent =
          mine.size === 0
            ? `${nameOf(fixture.participantAId)} x ${nameOf(fixture.participantBId)}`
            : nameOf(mine.has(fixture.participantAId ?? "") ? fixture.participantBId : fixture.participantAId);
        const when = [fixture.scheduledOn ? formatDay(fixture.scheduledOn) : null, fixture.startTime, fixture.court]
          .filter(Boolean)
          .join(" · ");
        games.push({
          tournamentId: tournament.id,
          tournamentName: tournament.name,
          opponent,
          when,
          fixture,
        });
      }
    }
  }

  return games.slice(0, 4);
}

function formatDay(value: string) {
  const [year, month, day] = value.slice(0, 10).split("-");
  return day && month && year ? `${day}/${month}/${year}` : value;
}

function RecentMatchCard({ match }: { match: MatchRecord }) {
  return (
    <Link
      to="/partidas/$matchId"
      params={{ matchId: match.id }}
      className="group relative flex items-center gap-3 overflow-hidden rounded-2xl border bg-card p-4 shadow-[var(--shadow-card)] transition-colors active:bg-accent"
    >
      <span aria-hidden className={cn("absolute inset-y-0 left-0 w-1.5", resultStripeClass(match.won))} />
      <span className={cn("grid size-12 shrink-0 place-items-center rounded-xl text-base font-bold", resultBadgeClass(match.won))}>
        {resultLetter(match.won)}
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <p className="truncate font-medium">{match.opponentName}</p>
          {match.sport ? <SportBadge sport={match.sport} /> : null}
          <span className={cn("shrink-0 rounded-full px-2 py-0.5 text-[0.65rem] font-semibold", resultBadgeClass(match.won))}>
            {resultLabel(match.won)}
          </span>
        </div>
        <p className="mt-0.5 text-xs text-muted-foreground">
          {formatShortDate(match.playedAt)}
          {courtApplies(match.sport) && match.courtType ? ` · ${match.courtType}` : ""}
        </p>
        <p className="mt-1.5 text-sm font-semibold tabular-nums">{match.score}</p>
      </div>
      <ChevronRight className="size-4 shrink-0 text-muted-foreground transition-transform group-active:translate-x-0.5" />
    </Link>
  );
}

function HomeLoading() {
  return (
    <>
      <Skeleton className="h-52 rounded-3xl" />
      <div className="grid grid-cols-3 gap-2">
        <Skeleton className="h-24 rounded-2xl" />
        <Skeleton className="h-24 rounded-2xl" />
        <Skeleton className="h-24 rounded-2xl" />
      </div>
      <div className="grid gap-3">
        <Skeleton className="h-5 w-32" />
        <Skeleton className="h-24 rounded-2xl" />
      </div>
    </>
  );
}

function HeroStat({ label, value }: { label: string; value: number }) {
  return (
    <div className="grid gap-0.5 text-center">
      <p className="text-lg font-bold tabular-nums leading-none">{value}</p>
      <p className="text-[0.65rem] opacity-80">{label}</p>
    </div>
  );
}

function SectionTitle({ title, to }: { title: string; to?: "/historico" | "/torneios" }) {
  return (
    <div className="flex items-center justify-between">
      <h2 className="text-base font-semibold">{title}</h2>
      {to ? (
        <Button asChild variant="ghost" size="sm" className="-mr-2 text-muted-foreground">
          <Link to={to}>
            Ver tudo
            <ChevronRight />
          </Link>
        </Button>
      ) : null}
    </div>
  );
}

function EmptyCard({
  icon: Icon,
  title,
  description,
  action,
}: {
  icon: typeof Trophy;
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="grid justify-items-center gap-3 rounded-2xl border border-dashed bg-card/60 px-5 py-8 text-center">
      <span className="grid size-11 place-items-center rounded-xl bg-muted text-muted-foreground">
        <Icon className="size-5" />
      </span>
      <div>
        <p className="font-medium">{title}</p>
        <p className="mt-1 text-sm text-muted-foreground">{description}</p>
      </div>
      {action}
    </div>
  );
}

function QuickAction({
  to,
  icon: Icon,
  label,
  primary,
}: {
  to: "/partidas/nova" | "/historico" | "/torneios";
  icon: typeof Plus;
  label: string;
  primary?: boolean;
}) {
  return (
    <Link
      to={to}
      aria-label={label}
      className={cn(
        "flex min-h-24 flex-col items-center justify-center gap-2 rounded-2xl border p-2 text-center text-xs font-semibold shadow-[var(--shadow-card)] transition-transform active:scale-[0.97]",
        primary ? "border-primary bg-primary text-primary-foreground" : "bg-card text-foreground",
      )}
    >
      <span className={cn("grid size-10 place-items-center rounded-xl", primary ? "bg-white/15" : "bg-accent text-accent-foreground")}>
        <Icon className="size-5" aria-hidden />
      </span>
      {label}
    </Link>
  );
}
