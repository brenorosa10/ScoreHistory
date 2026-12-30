import { useQuery } from "@tanstack/react-query";
import { useParams } from "@tanstack/react-router";
import { Trophy } from "lucide-react";
import { useState } from "react";
import { API_URL } from "@/lib/public-api";

type PublicMatch = { gameNumber?: number | null; roundLabel: string; score?: string | null; walkover: boolean; startTime?: string | null; a?: string | null; b?: string | null };
type PublicView = {
  name: string;
  categories: { name: string; championName?: string | null; format: string; matches: PublicMatch[] }[];
};

export function PublicTournamentPage() {
  const { token } = useParams({ from: "/publico/$token" });
  const [category, setCategory] = useState<string | null>(null);
  const board = useQuery({
    queryKey: ["public-tournament", token],
    queryFn: async (): Promise<PublicView> => {
      const response = await fetch(`${API_URL}/api/public/tournaments/${token}`);
      if (!response.ok) throw new Error("Link indisponível");
      return response.json() as Promise<PublicView>;
    },
  });
  const data = board.data;
  const current = data?.categories.find((item) => item.name === category) ?? data?.categories[0];
  return (
    <main className="mx-auto grid min-h-svh w-full max-w-3xl content-start gap-4 bg-background px-4 py-6 text-foreground md:px-8">
      <header className="rounded-3xl bg-primary p-5 text-primary-foreground shadow-[var(--shadow-card)]">
        <p className="text-xs font-semibold tracking-wide uppercase opacity-80">Quadro público</p>
        <h1 className="text-2xl font-bold break-words">{data?.name ?? (board.isPending ? "Carregando…" : "Etapa")}</h1>
      </header>
      {board.isError ? <p className="rounded-2xl border bg-card p-4 text-sm text-destructive">Esse link público não está disponível.</p> : null}
      {data && data.categories.length > 1 ? (
        <div className="flex gap-2 overflow-x-auto">
          {data.categories.map((item) => (
            <button key={item.name} type="button" onClick={() => setCategory(item.name)} className={current?.name === item.name ? "shrink-0 rounded-full bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground" : "shrink-0 rounded-full bg-muted px-3 py-1.5 text-sm font-medium"}>
              {item.name}
            </button>
          ))}
        </div>
      ) : null}
      {current ? (
        <section className="grid gap-3">
          <article className="rounded-2xl border bg-card p-4">
            <p className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">{current.name}</p>
            <p className="mt-1 flex items-center gap-2 text-xl font-bold break-words"><Trophy className="size-5 text-primary" /> {current.championName ?? "Campeão a definir"}</p>
          </article>
          {current.matches.length === 0 ? <p className="text-sm text-muted-foreground">Sem jogos publicados.</p> : null}
          {current.matches.map((match, index) => (
            <article key={index} className="grid gap-1 rounded-2xl border bg-card p-3 text-sm">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="font-semibold text-primary">{match.gameNumber ? `JG${match.gameNumber}` : "Jogo"}</span>
                <span className="text-muted-foreground">{match.roundLabel}</span>
                {match.startTime ? <span className="rounded-full bg-muted px-2 py-0.5">{match.startTime}</span> : null}
                {match.walkover ? <span className="rounded-full bg-warning/20 px-2 py-0.5 font-semibold text-warning-foreground">W.O.</span> : match.score ? <span className="rounded-full bg-success/15 px-2 py-0.5 font-semibold text-success">Feito</span> : <span className="rounded-full bg-muted px-2 py-0.5 text-muted-foreground">Pendente</span>}
              </div>
              <p className="font-medium break-words">{match.a ?? "A definir"} x {match.b ?? "A definir"}</p>
              {match.score && !match.walkover ? <p className="text-xs text-muted-foreground">{match.score}</p> : null}
            </article>
          ))}
        </section>
      ) : null}
    </main>
  );
}
