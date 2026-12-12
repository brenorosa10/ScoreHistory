import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useParams } from "@tanstack/react-router";
import { ChevronRight, Pencil } from "lucide-react";
import { useState } from "react";
import { OpponentDetailsDialog } from "@/components/opponent-details-dialog";
import { PageHeader } from "@/components/page-header";
import { ResourceMissing } from "@/components/resource-missing";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { confirmMatch, contestMatch, isNotFoundError } from "@/lib/api";
import { SportBadge } from "@/components/sport-badge";
import { formatDuration, formatFullDate, formatKilometers, opponentMeta } from "@/lib/format";
import { courtApplies } from "@/lib/player-sports";
import { ShareMatchCard } from "@/components/share-match-card";
import { ColoredScore } from "@/components/colored-score";
import { resultBannerClass, resultLabel } from "@/lib/match-result";
import { drawCount } from "@/lib/record";
import { dashboardHeadToHeadByOpponentQueryOptions, matchQueryOptions } from "@/lib/queries";
import { cn } from "@/lib/utils";

export function MatchDetailPage() {
  const { matchId } = useParams({ from: "/app/partidas/$matchId" });
  const { data: match, isPending, isError, error } = useQuery(matchQueryOptions(matchId));
  const { data: h2h, isPending: h2hPending } = useQuery(
    dashboardHeadToHeadByOpponentQueryOptions(match?.opponentId ?? "", match?.sport),
  );
  const [opponentOpen, setOpponentOpen] = useState(false);
  const [note, setNote] = useState("");
  const queryClient = useQueryClient();
  const confirm = useMutation({
    mutationFn: () => confirmMatch(matchId),
    onSuccess: (next) => {
      queryClient.setQueryData(matchQueryOptions(matchId).queryKey, next);
      void queryClient.invalidateQueries({ queryKey: ["pending-matches"] });
    },
  });
  const contest = useMutation({
    mutationFn: () => contestMatch(matchId, note),
    onSuccess: (next) => {
      queryClient.setQueryData(matchQueryOptions(matchId).queryKey, next);
      void queryClient.invalidateQueries({ queryKey: ["pending-matches"] });
    },
  });

  if (isPending) {
    return (
      <>
        <PageHeader title="Partida" back />
        <div className="grid gap-4 px-4 pt-4">
          <Skeleton className="h-11 w-24 rounded-xl" />
          <Skeleton className="h-36 rounded-2xl" />
          <Skeleton className="h-24 rounded-2xl" />
          <Skeleton className="h-24 rounded-2xl" />
        </div>
      </>
    );
  }

  if (isError || !match) {
    const missing = isNotFoundError(error);
    return (
      <>
        <PageHeader title="Partida" back />
        <ResourceMissing
          title={missing ? "Partida não encontrada" : "Não foi possível carregar a partida"}
          description={
            missing
              ? "Essa partida não existe ou foi excluída."
              : "Tente novamente em instantes."
          }
          actionTo="/historico"
          actionLabel="Voltar ao histórico"
        />
      </>
    );
  }

  const wins = h2h?.wins ?? 0;
  const losses = h2h?.losses ?? 0;
  const played = h2h?.played ?? 0;
  const draws = drawCount(played, wins, losses, h2h?.draws);
  const decided = wins + losses;
  const share = decided === 0 ? 0 : Math.round((wins / decided) * 100);

  const details = [
    { title: "Seus pontos fortes", value: match.strengths },
    { title: "Seus pontos fracos", value: match.weaknesses },
    { title: "Pontos fortes do adversário", value: match.opponentStrengths },
    { title: "Pontos fracos do adversário", value: match.opponentWeaknesses },
    { title: "Observações", value: match.notes },
  ].filter((item) => Boolean(item.value));

  return (
    <>
      <PageHeader
        title={match.opponentName}
        description={formatFullDate(match.playedAt)}
        back
        action={
          <Button asChild variant="outline" size="sm">
            <Link to="/partidas/$matchId/editar" params={{ matchId }}>
              <Pencil />
              Editar
            </Link>
          </Button>
        }
      />

      <main className="grid gap-5 px-4 pt-4">
        <section
          className={cn("grid gap-3 rounded-2xl p-5 shadow-lg", resultBannerClass(match.won))}
        >
          <p className="text-sm font-semibold tracking-wide uppercase opacity-80">
            {resultLabel(match.won)}
          </p>
          <div className="flex flex-wrap items-center gap-2">
            {match.sport ? <SportBadge sport={match.sport} className="bg-white/20 text-inherit" /> : null}
            {courtApplies(match.sport) && match.courtType ? (
            <span className={cn("rounded-full px-2.5 py-1 text-xs font-medium", match.won == null ? "bg-black/10" : "bg-white/20")}>
              {match.courtType}
            </span>
            ) : null}
            <span className={cn("rounded-full px-2.5 py-1 text-xs font-medium", match.won == null ? "bg-black/10" : "bg-white/20")}>
              {opponentMeta(match.opponentHandedness, match.opponentClass)}
            </span>
            {match.racketName ? (
              <span className={cn("rounded-full px-2.5 py-1 text-xs font-medium", match.won == null ? "bg-black/10" : "bg-white/20")}>
                {match.racketName}
              </span>
            ) : null}
          </div>
          <p className="text-xs font-semibold text-muted-foreground">{match.matchType === "doubles" ? "Duplas" : "Simples"}</p>
          {match.matchType === "doubles" && (match.partnerName || match.secondOpponentName) ? (
            <p className="text-sm">
              {match.partnerName ? `Dupla: ${match.partnerName}` : "Dupla não informada"}
              {match.secondOpponentName ? ` · Adversários: ${match.opponentName} e ${match.secondOpponentName}` : ""}
            </p>
          ) : null}
        </section>

        <section className="rounded-2xl border bg-card p-4 shadow-xs">
          <ColoredScore score={match.score} className="text-3xl leading-none font-bold" />
          {match.tournamentName ? <p className="mt-2 text-xs text-muted-foreground">Torneio: {match.tournamentName}</p> : null}
          {match.confirmationStatus ? (
            <p className="mt-2 text-xs font-medium">
              {match.confirmationStatus === "pending" ? "Pendente de confirmação" : match.confirmationStatus === "confirmed" ? "Confirmada" : "Contestada"}
              {match.confirmationNote ? ` · ${match.confirmationNote}` : ""}
            </p>
          ) : null}
          {match.canConfirm ? (
            <div className="mt-3 grid gap-2">
              <Button type="button" size="sm" onClick={() => confirm.mutate()} disabled={confirm.isPending}>Confirmar</Button>
              <input className="h-9 rounded-md border px-2 text-sm" placeholder="Nota da contestação (opcional)" value={note} onChange={(event) => setNote(event.target.value)} />
              <Button type="button" size="sm" variant="outline" onClick={() => contest.mutate()} disabled={contest.isPending}>Contestar</Button>
            </div>
          ) : null}
        </section>

        {match.durationMinutes != null || match.distanceKm != null || match.calories != null || match.avgHeartRate != null ? (
          <section className="flex flex-wrap gap-2">
            {match.durationMinutes != null ? (
              <span className="rounded-full bg-muted px-3 py-1 text-sm font-medium">{formatDuration(match.durationMinutes)}</span>
            ) : null}
            {match.distanceKm != null ? (
              <span className="rounded-full bg-muted px-3 py-1 text-sm font-medium">{formatKilometers(match.distanceKm)}</span>
            ) : null}
            {match.calories != null ? (
              <span className="rounded-full bg-muted px-3 py-1 text-sm font-medium">{match.calories} kcal</span>
            ) : null}
            {match.avgHeartRate != null ? (
              <span className="rounded-full bg-muted px-3 py-1 text-sm font-medium">{match.avgHeartRate} bpm</span>
            ) : null}
          </section>
        ) : null}

        <ShareMatchCard match={match} />

        <section className="rounded-2xl border bg-card p-0 shadow-xs">
          {h2hPending ? (
            <div className="grid gap-3 p-4">
              <Skeleton className="h-5 w-32" />
              <Skeleton className="h-4 w-48" />
              <Skeleton className="h-2 w-full rounded-full" />
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setOpponentOpen(true)}
              className="w-full rounded-2xl p-4 text-left transition-colors outline-none active:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50"
            >
              <div className="flex items-center justify-between gap-3">
                <div>
                  <h2 className="font-semibold">Head to head</h2>
                  <p className="text-xs text-muted-foreground">
                    {played} {played === 1 ? "jogo" : "jogos"} de {match.sport ?? "Tênis"} contra {match.opponentName}
                    {draws > 0 ? ` · ${draws === 1 ? "1 empate" : `${draws} empates`}` : ""}
                  </p>
                </div>
                <div className="flex items-center gap-1">
                  <p className="text-lg font-bold tabular-nums" aria-label={`${wins} vitórias, ${losses} derrotas${draws > 0 ? `, ${draws} empates` : ""}`}>
                    <span className="text-success">{wins}</span>
                    <span className="text-muted-foreground">-</span>
                    <span className="text-destructive">{losses}</span>
                  </p>
                  <ChevronRight className="size-4 text-muted-foreground" />
                </div>
              </div>
              {h2h?.bySport && h2h.bySport.length > 1 ? (
                <div className="mt-3 grid gap-1 text-xs text-muted-foreground">
                  {h2h.bySport.map((item) => (
                    <p key={item.sport} className="flex justify-between gap-3">
                      <span>{item.sport}</span>
                      <span className="tabular-nums">{item.wins}-{item.losses}</span>
                    </p>
                  ))}
                </div>
              ) : null}
              <div className="mt-3 h-2 overflow-hidden rounded-full bg-destructive/20">
                <div className="h-full rounded-full bg-success" style={{ width: `${share}%` }} />
              </div>
            </button>
          )}
        </section>

        <OpponentDetailsDialog
          opponentId={opponentOpen ? match.opponentId : null}
          h2h={h2h}
          onClose={() => setOpponentOpen(false)}
        />

        {details.length > 0 ? (
          <section className="grid gap-3 rounded-2xl border bg-card p-4 shadow-xs">
            {details.map((item) => (
              <div key={item.title} className="grid gap-1">
                <h3 className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
                  {item.title}
                </h3>
                <p className="text-sm break-words [overflow-wrap:anywhere]">{item.value}</p>
              </div>
            ))}
          </section>
        ) : (
          <p className="rounded-xl bg-muted px-3 py-6 text-center text-sm text-muted-foreground">
            Sem anotações nesta partida.
          </p>
        )}
      </main>
    </>
  );
}
