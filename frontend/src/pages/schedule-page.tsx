import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useParams } from "@tanstack/react-router";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { getTournament, suggestSchedule } from "@/lib/api";

export function SchedulePage() {
  const { tournamentId } = useParams({ from: "/app/torneios/$tournamentId/programacao" });
  const queryClient = useQueryClient();
  const tournament = useQuery({ queryKey: ["tournament", tournamentId], queryFn: () => getTournament(tournamentId) });
  const suggest = useMutation({
    mutationFn: () => suggestSchedule(tournamentId),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ["tournament", tournamentId] }),
  });
  const data = tournament.data;
  const matches = (data?.categories ?? []).flatMap((category) => category.matches.map((match) => ({ ...match, category: category.name, names: category.participants })));
  const days = [...new Set(matches.map((match) => match.scheduledOn ?? "sem-data"))];

  return (
    <>
      <PageHeader title="Programação" back />
      <main className="grid gap-4 px-4 pt-4">
        {data?.isOwner ? <Button type="button" onClick={() => suggest.mutate()} disabled={suggest.isPending}>Sugestão automática</Button> : null}
        {suggest.isError ? <p className="text-sm text-destructive">{suggest.error.message}</p> : null}
        {days.map((day) => (
          <section key={day} className="grid gap-2">
            <h2 className="text-sm font-semibold">{day === "sem-data" ? "Sem horário" : day}</h2>
            {matches.filter((match) => (match.scheduledOn ?? "sem-data") === day).map((match) => {
              const a = match.names.find((item) => item.id === match.participantAId)?.name ?? "A definir";
              const b = match.names.find((item) => item.id === match.participantBId)?.name ?? "A definir";
              return (
                <article key={match.id} className="rounded-2xl border bg-card p-3 text-sm">
                  <p className="text-xs text-muted-foreground">{match.category} · {match.roundLabel}{match.gameNumber ? ` · JG${match.gameNumber}` : ""}{match.startTime ? ` · ${match.startTime}` : ""}{match.court ? ` · ${match.court}` : ""}</p>
                  <p className="font-medium break-words">{a} x {b}</p>
                  {match.score ? <p>{match.walkover ? "W.O." : match.score}</p> : null}
                </article>
              );
            })}
          </section>
        ))}
      </main>
    </>
  );
}
