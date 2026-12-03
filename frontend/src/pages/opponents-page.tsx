import { useQuery } from "@tanstack/react-query";
import { Link, useNavigate, useSearch } from "@tanstack/react-router";
import { ChevronRight, Plus, Search, Users } from "lucide-react";
import { useEffect, useState } from "react";
import { EmptyState } from "@/components/empty-state";
import { PageHeader } from "@/components/page-header";
import { Pagination } from "@/components/pagination";
import { SportBadges } from "@/components/sport-badge";
import { SportFilter } from "@/components/sport-filter";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { DEFAULT_PAGE_SIZE } from "@/lib/api";
import { opponentMeta, toInitials } from "@/lib/format";
import { sportsOrTennis } from "@/lib/player-sports";
import { drawCount, h2hScore, h2hTone } from "@/lib/record";
import { meQueryOptions, opponentsQueryOptions } from "@/lib/queries";

export function OpponentsPage() {
  const navigate = useNavigate({ from: "/adversarios" });
  const search = useSearch({ from: "/app/adversarios" });
  const page = search.page ?? 1;
  const q = search.q ?? "";
  const esporte = search.esporte;
  const [query, setQuery] = useState(q);
  const debouncedQuery = useDebouncedValue(query);
  const { data: user } = useQuery(meQueryOptions());
  const { data, isPending, isFetching } = useQuery(
    opponentsQueryOptions({
      page,
      pageSize: DEFAULT_PAGE_SIZE,
      search: q,
      sport: esporte,
    }),
  );

  const opponents = data?.items ?? [];
  const totalCount = data?.totalCount ?? 0;
  const totalPages = data?.totalPages ?? 0;

  useEffect(() => {
    setQuery(q);
  }, [q]);

  useEffect(() => {
    if (debouncedQuery === q) {
      return;
    }

    void navigate({
      search: { page: 1, q: debouncedQuery || undefined, esporte },
      replace: true,
    });
  }, [debouncedQuery, esporte, navigate, q]);

  useEffect(() => {
    if (data && data.totalPages > 0 && page > data.totalPages) {
      void navigate({ search: { page: data.totalPages, q: q || undefined, esporte }, replace: true });
    }
  }, [data, esporte, navigate, page, q]);

  function goToPage(nextPage: number) {
    void navigate({ search: { page: nextPage, q: q || undefined, esporte } });
  }

  return (
    <>
      <PageHeader
        title="Adversários"
        description="Perfis, características e confrontos"
        back
        action={
          <Button asChild size="sm">
            <Link to="/adversarios/novo">
              <Plus />
              Novo
            </Link>
          </Button>
        }
      />

      <main className="grid gap-3 px-4 pt-4">
        <SportFilter
          sports={sportsOrTennis(user?.sports)}
          value={esporte}
          onChange={(next) => {
            void navigate({ search: { page: 1, q: q || undefined, esporte: next } });
          }}
        />
        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            className="pr-9 pl-9"
            type="search"
            placeholder="Buscar por nome"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            aria-label="Buscar adversário"
          />
          {isFetching ? (
            <Spinner className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-muted-foreground" />
          ) : null}
        </div>

        {isPending && !data ? (
          <div className="grid gap-3">
            <Skeleton className="h-28 rounded-2xl" />
            <Skeleton className="h-28 rounded-2xl" />
            <Skeleton className="h-28 rounded-2xl" />
          </div>
        ) : totalCount === 0 ? (
          <EmptyState
            icon={Users}
            title={q ? "Nenhum adversário encontrado" : "Nenhum adversário"}
            description={
              q
                ? "Tente outro nome ou limpe a busca para ver todos os perfis."
                : "Cadastre quem você enfrenta para acompanhar o head to head e os pontos a explorar."
            }
            action={
              q ? undefined : (
                <Button asChild size="sm" className="mt-1">
                  <Link to="/adversarios/novo">Cadastrar adversário</Link>
                </Button>
              )
            }
          />
        ) : (
          <>
            {opponents.map((opponent) => {
              const played = opponent.played ?? 0;
              const wins = opponent.wins ?? 0;
              const losses = opponent.losses ?? 0;
              const draws = drawCount(played, wins, losses, opponent.draws);

              return (
                <article
                  key={opponent.id}
                  role="link"
                  tabIndex={0}
                  aria-label={`Ver confrontos contra ${opponent.name}`}
                  className="grid min-w-0 cursor-pointer gap-3 overflow-hidden rounded-2xl border bg-card p-4 shadow-xs outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
                  onClick={() =>
                    void navigate({
                      to: "/adversarios/$opponentId",
                      params: { opponentId: opponent.id },
                    })
                  }
                  onKeyDown={(event) => {
                    if (event.key === "Enter" || event.key === " ") {
                      event.preventDefault();
                      void navigate({
                        to: "/adversarios/$opponentId",
                        params: { opponentId: opponent.id },
                      });
                    }
                  }}
                >
                  <div className="flex min-w-0 items-start gap-3">
                    <span className="grid size-11 shrink-0 place-items-center rounded-full bg-accent text-sm font-semibold text-accent-foreground">
                      {toInitials(opponent.name)}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex min-w-0 items-start gap-2">
                        <p className="min-w-0 flex-1 font-medium leading-snug break-words line-clamp-2">
                          {opponent.name}
                          {opponent.linked ? <span className="ml-1 align-middle text-[0.65rem] font-semibold text-primary">vinculado</span> : null}
                        </p>
                        <div className="flex shrink-0 items-center gap-1 pt-0.5">
                          <H2HBadge played={played} wins={wins} losses={losses} draws={draws} />
                          <ChevronRight className="size-4 text-muted-foreground" aria-hidden />
                        </div>
                      </div>
                      <p className="text-xs text-muted-foreground">
                        {opponentMeta(opponent.handedness, opponent.class)}
                      </p>
                      <SportBadges sports={opponent.sports} className="mt-1" />
                    </div>
                  </div>

                  {opponent.strengths || opponent.weaknesses ? (
                    <div className="grid gap-1 border-t pt-3 text-sm">
                      {opponent.strengths ? (
                        <p>
                          <span className="font-medium text-success">Forte: </span>
                          <span className="break-words text-muted-foreground [overflow-wrap:anywhere]">{opponent.strengths}</span>
                        </p>
                      ) : null}
                      {opponent.weaknesses ? (
                        <p>
                          <span className="font-medium text-destructive">Fraco: </span>
                          <span className="break-words text-muted-foreground [overflow-wrap:anywhere]">{opponent.weaknesses}</span>
                        </p>
                      ) : null}
                    </div>
                  ) : null}

                  {opponent.notes ? (
                    <p className="line-clamp-3 text-sm break-words text-muted-foreground [overflow-wrap:anywhere]">
                      {opponent.notes}
                    </p>
                  ) : null}
                </article>
              );
            })}

            <Pagination
              page={page}
              totalPages={totalPages}
              totalCount={totalCount}
              pageSize={DEFAULT_PAGE_SIZE}
              loading={isFetching}
              onPageChange={goToPage}
            />
          </>
        )}
      </main>
    </>
  );
}

function H2HBadge({
  played,
  wins,
  losses,
  draws,
}: {
  played: number;
  wins: number;
  losses: number;
  draws: number;
}) {
  const tone = h2hTone(wins, losses, played);
  if (tone === "none") {
    return <Badge variant="outline">Sem jogos</Badge>;
  }

  const variant = tone === "ahead" ? "win" : tone === "behind" ? "loss" : "tied";
  return (
    <Badge variant={variant} aria-label={`H2H ${h2hScore(wins, losses, draws)}`}>
      {h2hScore(wins, losses, draws)}
    </Badge>
  );
}
