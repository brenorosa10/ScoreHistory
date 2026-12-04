import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useParams } from "@tanstack/react-router";
import { useState } from "react";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { getTournament, suggestSchedule, type TournamentDetail } from "@/lib/api";
import { ResultSheet } from "@/pages/tournament-detail-page";

export function SchedulePage() {
  const { tournamentId } = useParams({ from: "/app/torneios/$tournamentId/programacao" });
  const queryClient = useQueryClient();
  const tournament = useQuery({ queryKey: ["tournament", tournamentId], queryFn: () => getTournament(tournamentId) });
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const [editing, setEditing] = useState<{ matchId: string; categoryId: string } | null>(null);
  const suggest = useMutation({
    mutationFn: () => suggestSchedule(tournamentId),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ["tournament", tournamentId] }),
  });
  const data = tournament.data;
  const categories = data?.categories ?? [];
  const active = categories.find((item) => item.id === categoryId) ?? null;
  const matches = categories
    .filter((category) => !active || category.id === active.id)
    .flatMap((category) => category.matches.map((match) => ({ ...match, category, categoryName: category.name })));
  const days = [...new Set(matches.map((match) => match.scheduledOn ?? "sem-data"))].sort();
  const editingMatch = editing ? matches.find((item) => item.id === editing.matchId) : null;

  return (
    <>
      <PageHeader title="Programação" back />
      <main className="grid gap-4 px-4 pt-4 pb-8">
        <div className="flex gap-2 overflow-x-auto">
          <button type="button" onClick={() => setCategoryId(null)} className={!active ? "shrink-0 rounded-full bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground" : "shrink-0 rounded-full bg-muted px-3 py-1.5 text-sm font-medium"}>Todas</button>
          {categories.map((category) => (
            <button key={category.id} type="button" onClick={() => setCategoryId(category.id)} className={active?.id === category.id ? "shrink-0 rounded-full bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground" : "shrink-0 rounded-full bg-muted px-3 py-1.5 text-sm font-medium"}>
              {category.name}
            </button>
          ))}
        </div>
        {data?.isOwner ? <Button type="button" onClick={() => suggest.mutate()} disabled={suggest.isPending}>Sugestão automática</Button> : null}
        {suggest.isError ? <p className="text-sm text-destructive">{suggest.error.message}</p> : null}
        {matches.length === 0 ? <p className="rounded-2xl border border-dashed p-6 text-center text-sm text-muted-foreground">Nenhum jogo nesta programação.</p> : null}
        {days.map((day) => {
          const ofDay = matches.filter((match) => (match.scheduledOn ?? "sem-data") === day).sort((a, b) => (a.startTime ?? "").localeCompare(b.startTime ?? ""));
          const times = [...new Set(ofDay.map((match) => match.startTime ?? "sem-hora"))];
          return (
            <section key={day} className="grid gap-3">
              <h2 className="text-base font-semibold">{day === "sem-data" ? "Sem data" : formatDay(day)}</h2>
              {times.map((time) => (
                <div key={time} className="grid gap-2">
                  <h3 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">{time === "sem-hora" ? "Horário livre" : time}</h3>
                  {ofDay.filter((match) => (match.startTime ?? "sem-hora") === time).map((match) => {
                    const a = match.category.participants.find((item) => item.id === match.participantAId)?.name ?? "A definir";
                    const b = match.category.participants.find((item) => item.id === match.participantBId)?.name ?? "A definir";
                    const open = match.canEdit && match.participantAId && match.participantBId && !match.bye;
                    return (
                      <button
                        key={match.id}
                        type="button"
                        disabled={!open}
                        onClick={() => setEditing({ matchId: match.id, categoryId: match.category.id })}
                        className="grid gap-2 rounded-2xl border bg-card p-3 text-left text-sm disabled:opacity-80"
                      >
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-xs font-semibold text-primary">{match.gameNumber ? `JG${match.gameNumber}` : match.roundLabel}</span>
                          <span className="text-xs text-muted-foreground">{match.categoryName}</span>
                          {match.court ? <span className="rounded-full bg-primary/15 px-2 py-0.5 text-xs font-medium text-primary">{match.court}</span> : null}
                          <MatchStatus score={match.score} walkover={match.walkover} />
                        </div>
                        <p className="font-medium break-words">{a} x {b}</p>
                        {match.score ? <p className="text-xs text-muted-foreground">{match.walkover ? "W.O." : match.score}</p> : null}
                      </button>
                    );
                  })}
                </div>
              ))}
            </section>
          );
        })}
      </main>
      {editingMatch?.participantAId && editingMatch.participantBId && data ? (
        <ResultSheet
          tournamentId={tournamentId}
          matchId={editingMatch.id}
          aId={editingMatch.participantAId}
          bId={editingMatch.participantBId}
          aName={editingMatch.category.participants.find((item) => item.id === editingMatch.participantAId)?.name ?? "Jogador A"}
          bName={editingMatch.category.participants.find((item) => item.id === editingMatch.participantBId)?.name ?? "Jogador B"}
          superTiebreak={editingMatch.category.superTiebreak ?? false}
          onClose={() => setEditing(null)}
          onSaved={(next: TournamentDetail) => {
            queryClient.setQueryData(["tournament", tournamentId], next);
            setEditing(null);
          }}
        />
      ) : null}
    </>
  );
}

function MatchStatus({ score, walkover }: { score?: string | null; walkover?: boolean }) {
  if (walkover) return <span className="rounded-full bg-warning/20 px-2 py-0.5 text-xs font-semibold text-warning-foreground">W.O.</span>;
  if (score) return <span className="rounded-full bg-success/15 px-2 py-0.5 text-xs font-semibold text-success">Feito</span>;
  return <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-semibold text-muted-foreground">Pendente</span>;
}

function formatDay(value: string) {
  const [year, month, day] = value.slice(0, 10).split("-");
  return day && month && year ? `${day}/${month}/${year}` : value;
}
