import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate, useParams, useSearch } from "@tanstack/react-router";
import { Pencil, Trophy } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { DeleteMatchDialog } from "@/components/delete-match-dialog";
import { EmptyState } from "@/components/empty-state";
import { PageHeader } from "@/components/page-header";
import { ResourceMissing } from "@/components/resource-missing";
import { Pagination } from "@/components/pagination";
import { SwipeableMatchRow } from "@/components/swipeable-match-row";
import { SportBadges } from "@/components/sport-badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { LoadingHint } from "@/components/ui/spinner";
import { createOpponentInvite, DEFAULT_PAGE_SIZE, deleteOpponent, isNotFoundError, unlinkOpponent, type MatchRecord } from "@/lib/api";
import { Dialog } from "@/components/ui/dialog";
import { formatMonth, opponentMeta, toInitials } from "@/lib/format";
import { ColoredScore } from "@/components/colored-score";
import { drawCount, h2hScore, recordSummary } from "@/lib/record";
import { setTone, setToneClass } from "@/lib/score";
import { dashboardQueryKey, matchesQueryKey, matchesQueryOptions, opponentQueryOptions, opponentSetsQueryOptions, opponentsQueryKey } from "@/lib/queries";

export function OpponentDetailPage() {
  const { opponentId } = useParams({ from: "/app/adversarios/$opponentId" });
  const navigate = useNavigate({ from: "/adversarios/$opponentId" });
  const search = useSearch({ from: "/app/adversarios/$opponentId" });
  const page = search.page ?? 1;
  const {
    data: opponent,
    isPending: opponentPending,
    isError,
    error,
  } = useQuery(opponentQueryOptions(opponentId));
  const { data: setHistory } = useQuery(opponentSetsQueryOptions(opponentId));
  const { data: matchesPage, isPending: matchesPending, isFetching: matchesFetching } = useQuery(
    matchesQueryOptions({
      page,
      pageSize: DEFAULT_PAGE_SIZE,
      opponentId,
    }),
  );

  const matches = matchesPage?.items ?? [];
  const grouped = useMemo(() => groupByMonth(matches), [matches]);
  const [revealedMatchId, setRevealedMatchId] = useState<string | null>(null);
  const [matchToDelete, setMatchToDelete] = useState<MatchRecord | null>(null);
  const [invitePath, setInvitePath] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const queryClient = useQueryClient();
  const invite = useMutation({
    mutationFn: () => createOpponentInvite(opponentId),
    onSuccess: (result) => setInvitePath(`${window.location.origin}${result.path}`),
  });
  const unlink = useMutation({
    mutationFn: () => unlinkOpponent(opponentId),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ["opponents", opponentId] }),
  });
  const removeOpponent = useMutation({
    mutationFn: () => deleteOpponent(opponentId),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: opponentsQueryKey });
      await queryClient.invalidateQueries({ queryKey: matchesQueryKey });
      await queryClient.invalidateQueries({ queryKey: dashboardQueryKey });
      queryClient.removeQueries({ queryKey: [...opponentsQueryKey, opponentId] });
      void navigate({ to: "/adversarios" });
    },
  });

  useEffect(() => {
    const totalPages = matchesPage?.totalPages ?? 0;
    if (totalPages > 0 && page > totalPages) {
      void navigate({ search: { page: totalPages }, replace: true });
    }
  }, [matchesPage, navigate, page]);

  function goToPage(nextPage: number) {
    void navigate({ search: { page: nextPage } });
  }

  if (opponentPending && !opponent) {
    return (
      <>
        <PageHeader title="Confrontos" back />
        <div className="grid gap-4 px-4 pt-4 md:px-8">
          <Skeleton className="h-28 rounded-2xl" />
          <Skeleton className="h-16 rounded-2xl" />
          <Skeleton className="h-16 rounded-2xl" />
        </div>
      </>
    );
  }

  if (isError || !opponent) {
    const missing = isNotFoundError(error);
    return (
      <>
        <PageHeader title="Confrontos" back />
        <ResourceMissing
          title={missing ? "Adversário não encontrado" : "Não foi possível carregar o adversário"}
          description={
            missing
              ? "Esse adversário não existe ou foi removido."
              : "Tente novamente em instantes."
          }
          actionTo="/adversarios"
          actionLabel="Voltar aos adversários"
        />
      </>
    );
  }

  const played = opponent.played ?? 0;
  const wins = opponent.wins ?? 0;
  const losses = opponent.losses ?? 0;
  const draws = drawCount(played, wins, losses, opponent.draws);

  return (
    <>
      <PageHeader
        title={opponent.name}
        description="Confrontos"
        back
        action={
          <Button asChild variant="outline" size="sm">
            <Link to="/adversarios/$opponentId/editar" params={{ opponentId }}>
              <Pencil />
              Editar
            </Link>
          </Button>
        }
      />

      <main className="grid gap-5 px-4 pt-4 md:px-8">
        <section className="grid gap-4 rounded-2xl border bg-card p-4 shadow-[var(--shadow-card)]">
          <div className="flex items-center gap-3">
            <span className="grid size-12 shrink-0 place-items-center rounded-full bg-accent text-sm font-semibold text-accent-foreground">
              {toInitials(opponent.name)}
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate font-medium">{opponent.name}</p>
              <p className="text-xs text-muted-foreground">
                {opponentMeta(opponent.handedness, opponent.class)}
              </p>
              <SportBadges sports={opponent.sports} className="mt-1" />
            </div>
            <p className="text-right text-sm font-semibold tabular-nums" aria-label={recordSummary(wins, draws, losses)}>
              {played > 0 ? h2hScore(wins, losses, draws) : "0-0"}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {opponent.linked ? <span className="rounded-full bg-primary/10 px-2 py-0.5 text-xs font-semibold text-primary">vinculado</span> : null}
            <Button type="button" size="sm" variant="outline" onClick={() => invite.mutate()}>Convidar</Button>
            {opponent.linked ? <Button type="button" size="sm" variant="outline" onClick={() => unlink.mutate()}>Desvincular</Button> : null}
          </div>
          {invitePath ? (
            <div className="grid gap-2 rounded-xl bg-muted p-3 text-sm">
              <p className="break-all">{invitePath}</p>
              <div className="flex gap-2">
                <Button type="button" size="sm" onClick={() => void navigator.clipboard.writeText(invitePath)}>Copiar</Button>
                <Button type="button" size="sm" variant="outline" onClick={() => void navigator.share?.({ title: "Convite ScoreHistory", url: invitePath })}>Compartilhar</Button>
              </div>
            </div>
          ) : null}
          <p className="text-xs text-muted-foreground">
            {played === 0
              ? "Nenhum confronto registrado"
              : `${played === 1 ? "1 confronto" : `${played} confrontos`} · ${recordSummary(wins, draws, losses)}`}
          </p>
          {opponent.strengths || opponent.weaknesses ? (
            <div className="grid gap-1 border-t pt-3 text-sm">
              {opponent.strengths ? (
                <p>
                  <span className="font-medium text-success">Forte: </span>
                  <span className="text-muted-foreground break-words [overflow-wrap:anywhere]">{opponent.strengths}</span>
                </p>
              ) : null}
              {opponent.weaknesses ? (
                <p>
                  <span className="font-medium text-destructive">Fraco: </span>
                  <span className="text-muted-foreground break-words [overflow-wrap:anywhere]">{opponent.weaknesses}</span>
                </p>
              ) : null}
            </div>
          ) : null}
          {opponent.sportStats && opponent.sportStats.length > 1 ? (
            <div className="grid gap-1 border-t pt-3 text-sm">
              {opponent.sportStats.map((item) => (
                <p key={item.sport} className="flex justify-between gap-3">
                  <span className="font-medium">{item.sport}</span>
                  <span className="tabular-nums text-muted-foreground">
                    {h2hScore(item.wins, item.losses, item.draws)} · {item.played} {item.played === 1 ? "jogo" : "jogos"}
                  </span>
                </p>
              ))}
            </div>
          ) : null}
        </section>

        <section className="grid gap-3">
          <h2 className="text-base font-semibold">Sets</h2>
          {!setHistory || setHistory.length === 0 ? (
            <p className="text-sm text-muted-foreground">Os sets de cada partida aparecem aqui.</p>
          ) : (
            setHistory.map((item) => (
              <Link
                key={item.matchId}
                to="/partidas/$matchId"
                params={{ matchId: item.matchId }}
                className="grid gap-2 rounded-2xl border bg-card p-3 text-sm shadow-[var(--shadow-card)]"
              >
                <span className="text-xs text-muted-foreground">{formatMonth(item.playedAt)} · {item.sport}</span>
                <ColoredScore score={item.score} className="font-semibold" />
                <span className="grid gap-1">
                  {item.sets.map((set) => (
                    <span key={`${item.matchId}-${set.label}`} className="flex justify-between tabular-nums">
                      <span>{set.label}</span>
                      <span className={setToneClass(setTone(set.mine, set.theirs))}>
                        {set.mine}-{set.theirs}
                        {set.tiebreakMine != null && set.tiebreakTheirs != null ? (
                          <span className="ml-1 text-[0.7em] opacity-80">
                            ({set.tiebreakMine}-{set.tiebreakTheirs})
                          </span>
                        ) : null}
                      </span>
                    </span>
                  ))}
                </span>
              </Link>
            ))
          )}
        </section>

        <section className="grid gap-3">
          <h2 className="text-base font-semibold">Partidas</h2>
          {matchesFetching && matchesPage ? (
            <LoadingHint label="Atualizando partidas..." />
          ) : null}
          {matchesPending && !matchesPage ? (
            <LoadingHint label="Carregando partidas..." />
          ) : matches.length === 0 ? (
            <EmptyState
              icon={Trophy}
              title="Nenhum confronto"
              description="Registre uma partida contra este adversário para ver o histórico aqui."
              action={
                <Button asChild size="sm" className="mt-1">
                  <Link to="/partidas/nova">Registrar partida</Link>
                </Button>
              }
            />
          ) : (
            grouped.map(([month, items]) => (
              <div key={month} className="grid gap-2">
                <p className="mt-1 text-xs font-medium tracking-wide text-muted-foreground uppercase">
                  {month}
                </p>
                {items.map((match) => (
                  <SwipeableMatchRow
                    key={match.id}
                    match={match}
                    hideOpponentName
                    revealed={revealedMatchId === match.id}
                    onRevealedChange={(open) => setRevealedMatchId(open ? match.id : null)}
                    onRequestDelete={() => {
                      setRevealedMatchId(null);
                      setMatchToDelete(match);
                    }}
                  />
                ))}
              </div>
            ))
          )}

          <Pagination
            page={page}
            totalPages={matchesPage?.totalPages ?? 0}
            totalCount={matchesPage?.totalCount ?? 0}
            pageSize={DEFAULT_PAGE_SIZE}
            loading={matchesFetching}
            onPageChange={goToPage}
          />
        </section>

        <Button type="button" variant="destructive" className="h-12" onClick={() => setConfirmDelete(true)}>
          Excluir adversário
        </Button>
      </main>

      <Dialog
        open={confirmDelete}
        onClose={() => { if (!removeOpponent.isPending) setConfirmDelete(false); }}
        title={`Excluir ${opponent.name}?`}
        description={`${played} partidas contra ele também serão apagadas. Isso não pode ser desfeito.`}
      >
        {removeOpponent.isError ? <p className="mb-3 text-sm text-destructive">{removeOpponent.error.message}</p> : null}
        <div className="grid grid-cols-2 gap-2">
          <Button type="button" variant="outline" disabled={removeOpponent.isPending} onClick={() => setConfirmDelete(false)}>Cancelar</Button>
          <Button type="button" variant="destructive" disabled={removeOpponent.isPending} onClick={() => removeOpponent.mutate()}>
            {removeOpponent.isPending ? "Excluindo..." : "Excluir"}
          </Button>
        </div>
      </Dialog>

      <DeleteMatchDialog
        match={matchToDelete}
        open={Boolean(matchToDelete)}
        onClose={() => setMatchToDelete(null)}
      />
    </>
  );
}

function groupByMonth(matches: MatchRecord[]): [string, MatchRecord[]][] {
  const groups = new Map<string, MatchRecord[]>();

  for (const match of matches) {
    const key = formatMonth(match.playedAt);
    const current = groups.get(key) ?? [];
    current.push(match);
    groups.set(key, current);
  }

  return [...groups.entries()];
}
