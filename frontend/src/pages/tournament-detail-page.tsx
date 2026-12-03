import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate, useParams } from "@tanstack/react-router";
import { Trophy } from "lucide-react";
import { useState } from "react";
import { ScoreBuilder } from "@/components/score-builder";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { deleteTournament, getTournament, saveTournamentResult, type TournamentDetail } from "@/lib/api";
import { emptySet, formatScore, scoreFieldError, suggestResult, type ScoreEntry } from "@/lib/score";

export function TournamentDetailPage() {
  const { tournamentId } = useParams({ from: "/app/torneios/$tournamentId" });
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const online = typeof navigator === "undefined" ? true : navigator.onLine;
  const tournament = useQuery({
    queryKey: ["tournament", tournamentId],
    queryFn: () => getTournament(tournamentId),
    enabled: online,
  });
  const remove = useMutation({
    mutationFn: () => deleteTournament(tournamentId),
    onSuccess: () => void navigate({ to: "/torneios" }),
  });

  if (!online) {
    return (
      <>
        <PageHeader title="Torneio" back />
        <p className="px-4 pt-4 text-sm text-muted-foreground">Conecte-se à internet para abrir o torneio.</p>
      </>
    );
  }

  const data = tournament.data;
  return (
    <>
      <PageHeader title={data?.name ?? "Torneio"} back />
      {tournament.isPending || !data ? <p className="px-4 pt-4 text-sm text-muted-foreground">Carregando…</p> : null}
      {data ? (
        <main className="grid gap-4 px-4 pt-4">
          <p className="text-sm text-muted-foreground">
            {data.format === "single" ? "Eliminatória simples" : "Todos contra todos"}
            {data.bestOf ? ` · melhor de ${data.bestOf}` : ""}
            {" · "}
            {data.status === "finished" ? "Finalizado" : "Em andamento"}
          </p>
          {data.championName ? (
            <section className="grid gap-2 rounded-2xl bg-primary p-4 text-primary-foreground">
              <p className="flex items-center gap-2 text-sm font-medium"><Trophy className="size-4" /> Campeão</p>
              <p className="text-2xl font-bold">{data.championName}</p>
              <Button type="button" variant="secondary" onClick={() => void shareChampion(data)}>Compartilhar</Button>
            </section>
          ) : null}
          {data.format === "robin" && data.standings ? <Standings rows={data.standings} /> : null}
          <Bracket tournament={data} onSaved={(next) => queryClient.setQueryData(["tournament", tournamentId], next)} />
          {data.isOwner ? (
            <Button type="button" variant="outline" onClick={() => { if (window.confirm("Excluir o torneio? As partidas já criadas no histórico permanecem.")) remove.mutate(); }}>
              Excluir torneio
            </Button>
          ) : null}
        </main>
      ) : null}
    </>
  );
}

function Standings({ rows }: { rows: NonNullable<TournamentDetail["standings"]> }) {
  return (
    <section className="overflow-x-auto rounded-2xl border">
      <table className="w-full text-left text-xs">
        <thead className="bg-muted text-muted-foreground">
          <tr>
            {["", "J", "V", "D", "Sets", "Games", "Pts"].map((label) => <th key={label} className="px-2 py-2 font-medium">{label}</th>)}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.id} className="border-t">
              <td className="px-2 py-2 font-medium">{row.name}</td>
              <td className="px-2 py-2">{row.played}</td>
              <td className="px-2 py-2 text-success">{row.wins}</td>
              <td className="px-2 py-2 text-destructive">{row.losses}</td>
              <td className="px-2 py-2">{row.sets}</td>
              <td className="px-2 py-2">{row.games}</td>
              <td className="px-2 py-2 font-semibold">{row.points}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

function Bracket({ tournament, onSaved }: { tournament: TournamentDetail; onSaved: (next: TournamentDetail) => void }) {
  const names = new Map(tournament.participants.map((item) => [item.id, item.name]));
  const rounds = [...new Set(tournament.matches.map((item) => item.round))];
  const [editing, setEditing] = useState<string | null>(null);
  return (
    <div className="flex gap-3 overflow-x-auto pb-2">
      {rounds.map((round) => (
        <div key={round} className="grid w-56 shrink-0 content-start gap-2">
          <h2 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">{tournament.matches.find((item) => item.round === round)?.roundLabel}</h2>
          {tournament.matches.filter((item) => item.round === round).map((match) => (
            <article key={match.id} className="grid gap-1 rounded-xl border bg-card p-2 text-sm">
              <Player name={match.participantAId ? names.get(match.participantAId) ?? "A definir" : "A definir"} winner={match.winnerParticipantId === match.participantAId && !!match.winnerParticipantId} />
              <Player name={match.bye ? "BYE" : match.participantBId ? names.get(match.participantBId) ?? "A definir" : "A definir"} winner={match.winnerParticipantId === match.participantBId && !!match.winnerParticipantId} />
              {match.score ? <p className="text-xs text-muted-foreground">{match.score}</p> : null}
              {match.canEdit && !match.bye && match.participantAId && match.participantBId ? (
                <button type="button" className="text-left text-xs font-medium text-primary" onClick={() => setEditing(editing === match.id ? null : match.id)}>
                  {match.score ? "Corrigir" : "Lançar resultado"}
                </button>
              ) : null}
              {editing === match.id && match.participantAId && match.participantBId ? (
                <ResultForm
                  tournamentId={tournament.id}
                  matchId={match.id}
                  aId={match.participantAId}
                  bId={match.participantBId}
                  aName={names.get(match.participantAId) ?? "A"}
                  bName={names.get(match.participantBId) ?? "B"}
                  onSaved={(next) => { onSaved(next); setEditing(null); }}
                />
              ) : null}
            </article>
          ))}
        </div>
      ))}
    </div>
  );
}

function Player({ name, winner }: { name: string; winner: boolean }) {
  return <p className={winner ? "font-semibold text-success" : ""}>{name}</p>;
}

function ResultForm({
  tournamentId,
  matchId,
  aId,
  bId,
  aName,
  bName,
  onSaved,
}: {
  tournamentId: string;
  matchId: string;
  aId: string;
  bId: string;
  aName: string;
  bName: string;
  onSaved: (next: TournamentDetail) => void;
}) {
  const [sets, setSets] = useState<ScoreEntry[]>([emptySet()]);
  const [winner, setWinner] = useState(aId);
  const [warning, setWarning] = useState<string | null>(null);
  const mutation = useMutation({
    mutationFn: () => saveTournamentResult(tournamentId, matchId, formatScore(sets), winner),
    onSuccess: onSaved,
  });
  return (
    <form
      className="grid gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        const message = scoreFieldError(sets);
        if (message) {
          setWarning(message);
          return;
        }
        const suggested = suggestResult(sets);
        const marked = winner === aId ? "true" : "false";
        setWarning(suggested && suggested !== "draw" && suggested !== marked ? "O placar não bate com o vencedor marcado. O resultado será salvo mesmo assim." : null);
        mutation.mutate();
      }}
    >
      <p className="text-xs text-muted-foreground">Placar de {aName}</p>
      <ScoreBuilder value={sets} onChange={setSets} />
      <label className="text-xs">Vencedor
        <select className="mt-1 h-9 w-full rounded-md border bg-background px-2" value={winner} onChange={(event) => setWinner(event.target.value)}>
          <option value={aId}>{aName}</option>
          <option value={bId}>{bName}</option>
        </select>
      </label>
      {warning ? <p className="text-xs text-warning">{warning}</p> : null}
      {mutation.isError ? <p className="text-xs text-destructive">{mutation.error.message}</p> : null}
      <Button type="submit" size="sm" disabled={mutation.isPending}>Salvar</Button>
    </form>
  );
}

async function shareChampion(tournament: TournamentDetail) {
  const canvas = document.createElement("canvas");
  canvas.width = 900;
  canvas.height = 500;
  const context = canvas.getContext("2d");
  if (!context) return;
  context.fillStyle = "#14532d";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.fillStyle = "#ffffff";
  context.font = "bold 54px sans-serif";
  context.fillText(tournament.championName ?? "", 48, 230);
  context.font = "28px sans-serif";
  context.fillText(tournament.name, 48, 300);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
  if (!blob) return;
  const file = new File([blob], "campeao.png", { type: "image/png" });
  const nav = navigator as Navigator & { canShare?: (data: ShareData) => boolean };
  if (nav.share && nav.canShare?.({ files: [file] })) {
    await nav.share({ files: [file], title: `Campeão: ${tournament.championName}` });
    return;
  }
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = "campeao.png";
  link.click();
  URL.revokeObjectURL(url);
}
