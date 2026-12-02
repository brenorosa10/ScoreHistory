import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate, useSearch } from "@tanstack/react-router";
import { Trophy } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { DeleteMatchDialog } from "@/components/delete-match-dialog";
import { EmptyState } from "@/components/empty-state";
import { PageHeader } from "@/components/page-header";
import { Pagination } from "@/components/pagination";
import { SwipeableMatchRow } from "@/components/swipeable-match-row";
import { SportFilter } from "@/components/sport-filter";
import { WinRateRing } from "@/components/win-rate-ring";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { LoadingHint } from "@/components/ui/spinner";
import { deleteMatches, restoreMatches, type MatchRecord } from "@/lib/api";
import { DEFAULT_PAGE_SIZE } from "@/lib/api";
import { formatMonth } from "@/lib/format";
import { drawCount, recordSummary, WIN_RATE_HINT, winRatePercent } from "@/lib/record";
import { sportsOrTennis } from "@/lib/player-sports";
import {
  dashboardQueryKey,
  dashboardSummaryQueryOptions,
  matchesQueryKey,
  matchesQueryOptions,
  meQueryOptions,
  opponentsQueryKey,
} from "@/lib/queries";
import { cn } from "@/lib/utils";

type Filter = "all" | "wins" | "losses" | "draws";

const filters: { value: Filter; label: string }[] = [
  { value: "all", label: "Todas" },
  { value: "wins", label: "Vitórias" },
  { value: "losses", label: "Derrotas" },
  { value: "draws", label: "Empates" },
];

export function HistoryPage() {
  const navigate = useNavigate({ from: "/historico" });
  const search = useSearch({ from: "/app/historico" });
  const page = search.page ?? 1;
  const filtro: Filter = search.filtro ?? "all";
  const esporte = search.esporte;
  const { data: user } = useQuery(meQueryOptions());
  const { data: summary, isPending: summaryPending } = useQuery(dashboardSummaryQueryOptions(esporte));
  const { data: matchesPage, isPending: matchesPending, isFetching: matchesFetching } = useQuery(
    matchesQueryOptions({
      page,
      pageSize: DEFAULT_PAGE_SIZE,
      filter: filtro,
      sport: esporte,
    }),
  );

  const matches = matchesPage?.items ?? [];
  const grouped = useMemo(() => groupByMonth(matches), [matches]);
  const isPending = summaryPending || matchesPending;
  const empty = (summary?.matches ?? 0) === 0;
  const [revealedMatchId, setRevealedMatchId] = useState<string | null>(null);
  const [matchToDelete, setMatchToDelete] = useState<MatchRecord | null>(null);
  const [selecting, setSelecting] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [pendingBatch, setPendingBatch] = useState(false);
  const [undo, setUndo] = useState<MatchRecord[] | null>(null);
  const undoTimer = useRef<number | null>(null);
  const queryClient = useQueryClient();

  function showUndo(deleted: MatchRecord[]) {
    if (undoTimer.current) {
      window.clearTimeout(undoTimer.current);
    }
    setUndo(deleted);
    undoTimer.current = window.setTimeout(() => setUndo(null), 6000);
  }

  async function refreshAfterDelete(ids: string[]) {
    for (const id of ids) {
      queryClient.removeQueries({ queryKey: [...matchesQueryKey, id] });
    }
    await queryClient.invalidateQueries({ queryKey: matchesQueryKey });
    await queryClient.invalidateQueries({ queryKey: opponentsQueryKey });
    await queryClient.invalidateQueries({ queryKey: dashboardQueryKey });
  }

  const batchDelete = useMutation({
    mutationFn: (ids: string[]) => deleteMatches(ids),
    onSuccess: async (deleted) => {
      setSelecting(false);
      setSelectedIds([]);
      setPendingBatch(false);
      showUndo(deleted);
      await refreshAfterDelete(deleted.map((match) => match.id));
    },
  });

  const restore = useMutation({
    mutationFn: (matches: MatchRecord[]) => restoreMatches(matches),
    onSuccess: async () => {
      setUndo(null);
      await queryClient.invalidateQueries({ queryKey: matchesQueryKey });
      await queryClient.invalidateQueries({ queryKey: dashboardQueryKey });
    },
  });

  useEffect(() => {
    const totalPages = matchesPage?.totalPages ?? 0;
    if (totalPages > 0 && page > totalPages) {
      void navigate({
        search: { page: totalPages, filtro: filtro === "all" ? undefined : filtro, esporte },
        replace: true,
      });
    }
  }, [esporte, filtro, matchesPage, navigate, page]);

  function setFilter(next: Filter) {
    void navigate({ search: { page: 1, filtro: next === "all" ? undefined : next, esporte } });
  }

  function goToPage(nextPage: number) {
    void navigate({ search: { page: nextPage, filtro: filtro === "all" ? undefined : filtro, esporte } });
  }

  return (
    <>
      <PageHeader title="Histórico" description="Resultados e aproveitamento" back />

      <main className="grid gap-6 px-4 pt-4">
        {isPending && !summary ? (
          <LoadingState />
        ) : empty ? (
          <EmptyState
            icon={Trophy}
            title="Nenhuma partida registrada"
            description="Toque no botão + para registrar seu primeiro jogo e começar a acompanhar sua evolução."
            action={
              <Button asChild className="mt-1">
                <Link to="/partidas/nova">Registrar partida</Link>
              </Button>
            }
          />
        ) : (
          <>
            <section className="rounded-2xl bg-primary p-5 text-primary-foreground">
              <div className="flex items-center gap-5">
                <WinRateRing
                  value={winRatePercent(summary?.wins ?? 0, summary?.losses ?? 0)}
                  label={WIN_RATE_HINT}
                />
                <div className="grid min-w-0 gap-2">
                  <p className="text-3xl leading-none font-bold">
                    {summary?.wins ?? 0}
                    <span className="opacity-60">-</span>
                    {summary?.losses ?? 0}
                  </p>
                  <p className="text-sm opacity-80">
                    {recordSummary(
                      summary?.wins ?? 0,
                      drawCount(summary?.matches ?? 0, summary?.wins ?? 0, summary?.losses ?? 0, summary?.draws),
                      summary?.losses ?? 0,
                    )}
                  </p>
                  <p className="text-sm opacity-80">
                    {summary?.matches === 1
                      ? "1 partida registrada"
                      : `${summary?.matches ?? 0} partidas registradas`}
                  </p>
                  <p className="text-xs opacity-70">{WIN_RATE_HINT}</p>
                  {summary?.streakCount ? (
                    <span className="w-fit rounded-full bg-primary-foreground/15 px-2.5 py-1 text-xs font-semibold">
                      {summary.streakCount} {summary.streakWon ? "vitórias" : "derrotas"} seguidas
                    </span>
                  ) : null}
                </div>
              </div>
            </section>

            <SportFilter
              sports={sportsOrTennis(user?.sports)}
              value={esporte}
              onChange={(next) => {
                void navigate({
                  search: { page: 1, filtro: filtro === "all" ? undefined : filtro, esporte: next },
                });
              }}
            />

            <section className="grid gap-3">
              <div className="flex items-center justify-between gap-3">
                <SectionTitle>Partidas</SectionTitle>
                <Button
                  type="button"
                  variant={selecting ? "secondary" : "outline"}
                  size="sm"
                  onClick={() => {
                    setSelecting((current) => !current);
                    setSelectedIds([]);
                    setRevealedMatchId(null);
                  }}
                >
                  {selecting ? "Cancelar" : "Selecionar"}
                </Button>
                <div className="flex flex-wrap justify-end gap-1 rounded-full bg-muted p-1">
                  {filters.map((item) => (
                    <button
                      key={item.value}
                      type="button"
                      onClick={() => setFilter(item.value)}
                      aria-pressed={filtro === item.value}
                      className={cn(
                        "rounded-full px-3 py-1 text-xs font-medium transition-colors",
                        filtro === item.value
                          ? "bg-background text-foreground shadow-xs"
                          : "text-muted-foreground",
                      )}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
              </div>

              {matchesFetching && matchesPage ? (
                <LoadingHint label="Atualizando partidas..." />
              ) : null}
              {matchesPending && !matchesPage ? (
                <LoadingHint label="Carregando partidas..." />
              ) : matches.length === 0 ? (
                <p className="rounded-xl bg-muted px-3 py-6 text-center text-sm text-muted-foreground">
                  Nenhuma partida neste filtro.
                </p>
              ) : (
                grouped.map(([month, items]) => (
                  <div key={month} className="grid gap-2">
                    <p className="mt-1 text-xs font-medium tracking-wide text-muted-foreground uppercase">
                      {month}
                    </p>
                    {items.map((match) => (
                      <div key={match.id} className="flex items-center gap-2">
                        {selecting ? (
                          <input
                            type="checkbox"
                            className="size-6 shrink-0 accent-primary"
                            aria-label={`Selecionar partida contra ${match.opponentName}`}
                            checked={selectedIds.includes(match.id)}
                            onChange={() => {
                              setSelectedIds((current) =>
                                current.includes(match.id)
                                  ? current.filter((id) => id !== match.id)
                                  : [...current, match.id],
                              );
                            }}
                          />
                        ) : null}
                        <div className="min-w-0 flex-1">
                          <SwipeableMatchRow
                            match={match}
                            revealed={!selecting && revealedMatchId === match.id}
                            onRevealedChange={(open) => {
                              if (!selecting) {
                                setRevealedMatchId(open ? match.id : null);
                              }
                            }}
                            onRequestDelete={() => {
                              if (selecting) {
                                return;
                              }
                              setRevealedMatchId(null);
                              setMatchToDelete(match);
                            }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                ))
              )}

              {selecting ? (
                <Button
                  type="button"
                  variant="destructive"
                  disabled={selectedIds.length === 0 || batchDelete.isPending}
                  onClick={() => setPendingBatch(true)}
                >
                  Excluir {selectedIds.length === 1 ? "1 partida" : `${selectedIds.length} partidas`}
                </Button>
              ) : null}

              <Pagination
                page={page}
                totalPages={matchesPage?.totalPages ?? 0}
                totalCount={matchesPage?.totalCount ?? 0}
                pageSize={DEFAULT_PAGE_SIZE}
                loading={matchesFetching}
                onPageChange={goToPage}
              />
            </section>
          </>
        )}
      </main>

      <DeleteMatchDialog
        match={matchToDelete}
        open={Boolean(matchToDelete)}
        description="Você pode desfazer nos próximos segundos."
        onClose={() => setMatchToDelete(null)}
        onDeleted={() => {
          if (matchToDelete) {
            showUndo([matchToDelete]);
          }
        }}
      />

      <Dialog
        open={pendingBatch}
        onClose={() => {
          if (!batchDelete.isPending) {
            setPendingBatch(false);
          }
        }}
        title={selectedIds.length === 1 ? "Excluir partida?" : `Excluir ${selectedIds.length} partidas?`}
        description="Você pode desfazer nos próximos segundos."
      >
        <div className="grid grid-cols-2 gap-2">
          <Button type="button" variant="outline" onClick={() => setPendingBatch(false)} disabled={batchDelete.isPending}>
            Cancelar
          </Button>
          <Button
            type="button"
            variant="destructive"
            loading={batchDelete.isPending}
            onClick={() => batchDelete.mutate(selectedIds)}
          >
            Excluir
          </Button>
        </div>
      </Dialog>

      {undo ? (
        <div className="fixed inset-x-4 bottom-4 z-50 mx-auto flex max-w-md items-center justify-between gap-3 rounded-2xl bg-foreground px-4 py-3 text-sm text-background shadow-lg">
          <span>{undo.length === 1 ? "Partida excluída" : `${undo.length} partidas excluídas`}</span>
          <button
            type="button"
            className="font-semibold underline"
            disabled={restore.isPending}
            onClick={() => restore.mutate(undo)}
          >
            Desfazer
          </button>
        </div>
      ) : null}
      {batchDelete.isError || restore.isError ? (
        <p role="alert" className="px-4 text-sm font-medium text-destructive">
          {batchDelete.error instanceof Error
            ? batchDelete.error.message
            : restore.error instanceof Error
              ? restore.error.message
              : "Não foi possível atualizar as partidas."}
        </p>
      ) : null}
    </>
  );
}

function SectionTitle({ icon: Icon, children }: { icon?: typeof Trophy; children: React.ReactNode }) {
  return (
    <h2 className="flex items-center gap-2 text-base font-semibold">
      {Icon ? <Icon className="size-4 text-muted-foreground" /> : null}
      {children}
    </h2>
  );
}

function LoadingState() {
  return (
    <div className="grid gap-4">
      <Skeleton className="h-36 rounded-2xl" />
      <Skeleton className="h-5 w-32" />
      <Skeleton className="h-14 rounded-xl" />
      <Skeleton className="h-16 rounded-2xl" />
      <Skeleton className="h-16 rounded-2xl" />
    </div>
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
