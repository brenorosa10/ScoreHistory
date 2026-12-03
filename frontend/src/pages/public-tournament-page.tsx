import { useQuery } from "@tanstack/react-query";
import { useParams } from "@tanstack/react-router";
import { API_URL } from "@/lib/public-api";

type PublicView = {
  name: string;
  categories: { name: string; championName?: string | null; format: string; matches: { gameNumber?: number | null; roundLabel: string; score?: string | null; walkover: boolean; startTime?: string | null; a?: string | null; b?: string | null }[] }[];
};

export function PublicTournamentPage() {
  const { token } = useParams({ from: "/publico/$token" });
  const board = useQuery({
    queryKey: ["public-tournament", token],
    queryFn: async (): Promise<PublicView> => {
      const response = await fetch(`${API_URL}/api/public/tournaments/${token}`);
      if (!response.ok) throw new Error("Link indisponível");
      return response.json() as Promise<PublicView>;
    },
  });
  const data = board.data;
  return (
    <main className="mx-auto grid min-h-svh w-full max-w-md gap-4 px-4 py-6">
      <h1 className="text-2xl font-bold">{data?.name ?? "Etapa"}</h1>
      {board.isError ? <p className="text-sm text-destructive">Esse link público não está disponível.</p> : null}
      {data?.categories.map((category) => (
        <section key={category.name} className="grid gap-2 rounded-2xl border bg-card p-4">
          <h2 className="font-semibold">{category.name}</h2>
          {category.championName ? <p className="text-sm text-success">Campeão: {category.championName}</p> : null}
          {category.matches.map((match, index) => (
            <p key={index} className="text-sm break-words">
              {match.gameNumber ? `JG${match.gameNumber} · ` : ""}{match.roundLabel}: {match.a ?? "A definir"} x {match.b ?? "A definir"}
              {match.startTime ? ` · ${match.startTime}` : ""}
              {match.score ? ` · ${match.walkover ? "W.O." : match.score}` : ""}
            </p>
          ))}
        </section>
      ))}
    </main>
  );
}
