import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate, useParams } from "@tanstack/react-router";
import { Trophy } from "lucide-react";
import { useState } from "react";
import { ScoreBuilder } from "@/components/score-builder";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { deleteTournament, downloadStageWorkbook, getTournament, promoteParticipant, saveTournamentResult, type TournamentCategory, type TournamentDetail } from "@/lib/api";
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
  const [categoryId, setCategoryId] = useState<string | null>(null);

  if (!online) {
    return (
      <>
        <PageHeader title="Torneio" back />
        <p className="px-4 pt-4 text-sm text-muted-foreground">Conecte-se à internet para abrir o torneio.</p>
      </>
    );
  }

  const data = tournament.data;
  const category = data?.categories.find((item) => item.id === categoryId) ?? data?.categories[0];
  return (
    <>
      <PageHeader title={data?.name ?? "Torneio"} back />
      {tournament.isPending || !data || !category ? <p className="px-4 pt-4 text-sm text-muted-foreground">Carregando…</p> : null}
      {data && category ? (
        <main className="grid gap-4 px-4 pt-4">
          <div className="flex items-center justify-between gap-2">
            <p className="text-sm text-muted-foreground">{data.status === "finished" ? "Finalizado" : "Em andamento"}</p>
            <div className="flex flex-wrap gap-2">
              {data.isOwner ? <Button asChild size="sm" variant="outline"><Link to="/torneios/$tournamentId/editar" params={{ tournamentId: data.id }}>Editar</Link></Button> : null}
              <Button asChild size="sm" variant="outline"><Link to="/torneios/$tournamentId/programacao" params={{ tournamentId: data.id }}>Programação</Link></Button>
              <Button asChild size="sm" variant="outline"><Link to="/torneios/$tournamentId/campeoes" params={{ tournamentId: data.id }}>Campeões</Link></Button>
              {data.circuitId ? <Button asChild size="sm" variant="outline"><Link to="/circuitos/$circuitId" params={{ circuitId: data.circuitId }}>Circuito</Link></Button> : null}
              {data.isOwner ? <Button size="sm" variant="outline" onClick={() => void downloadStageWorkbook(data.id)}>Exportar</Button> : null}
            </div>
          </div>
          {data.categories.length > 1 ? (
            <div className="flex gap-2 overflow-x-auto">
              {data.categories.map((item) => (
                <button key={item.id} type="button" onClick={() => setCategoryId(item.id)} className={item.id === category.id ? "shrink-0 rounded-full bg-primary px-3 py-1 text-sm text-primary-foreground" : "shrink-0 rounded-full bg-muted px-3 py-1 text-sm"}>
                  {item.name}
                </button>
              ))}
            </div>
          ) : (
            <p className="text-sm font-medium">{category.name}</p>
          )}
          <p className="text-sm text-muted-foreground">
            {category.format === "groups" ? `Grupos + mata-mata · ${category.groupCount ?? 2} grupos` : category.format === "single" ? "Eliminatória simples" : "Todos contra todos"}
            {category.bestOf ? ` · melhor de ${category.bestOf}` : ""}
          </p>
          {category.championName ? (
            <section className="grid gap-2 rounded-2xl bg-primary p-4 text-primary-foreground">
              <p className="flex items-center gap-2 text-sm font-medium"><Trophy className="size-4" /> Campeão · {category.name}</p>
              <p className="text-2xl font-bold break-words">{category.championName}</p>
              <Button type="button" variant="secondary" onClick={() => void shareChampion(data.name, category.name, category.championName ?? "")}>Compartilhar</Button>
            </section>
          ) : null}
          {data.isOwner ? (
            <ul className="grid gap-1 text-sm">
              {category.participants.filter((item) => item.tournamentOnly).map((item) => (
                <li key={item.id} className="flex items-center justify-between gap-2">
                  <span className="break-words">{item.name}</span>
                  <button type="button" className="shrink-0 text-xs font-medium text-primary" onClick={() => void promoteParticipant(data.id, item.id).then((next) => queryClient.setQueryData(["tournament", tournamentId], next))}>
                    Adicionar aos adversários
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
          {category.format === "robin" && category.standings ? <Standings rows={category.standings} /> : null}
          <Bracket tournamentId={data.id} category={category} onSaved={(next) => queryClient.setQueryData(["tournament", tournamentId], next)} />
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

function Standings({ rows }: { rows: NonNullable<TournamentCategory["standings"]> }) {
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

function Bracket({ tournamentId, category, onSaved }: { tournamentId: string; category: TournamentCategory; onSaved: (next: TournamentDetail) => void }) {
  const names = new Map(category.participants.map((item) => [item.id, item.name]));
  const rounds = [...new Set(category.matches.map((item) => item.round))];
  const [editing, setEditing] = useState<string | null>(null);
  const match = category.matches.find((item) => item.id === editing);
  return (
    <>
      <div className="flex gap-3 overflow-x-auto pb-2">
        {rounds.map((round) => (
          <div key={round} className="grid w-56 shrink-0 content-start gap-2">
            <h2 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">{category.matches.find((item) => item.round === round)?.roundLabel}</h2>
            {category.matches.filter((item) => item.round === round).map((item) => (
              <article key={item.id} className="grid gap-1 rounded-xl border bg-card p-2 text-sm">
                {item.gameNumber ? <p className="text-[0.65rem] font-semibold text-primary">JG{item.gameNumber}</p> : null}
                <Player name={item.participantAId ? names.get(item.participantAId) ?? "A definir" : "A definir"} winner={item.winnerParticipantId === item.participantAId && !!item.winnerParticipantId} withdrawn={category.participants.find((person) => person.id === item.participantAId)?.withdrawn} />
                <Player name={item.bye ? "BYE" : item.participantBId ? names.get(item.participantBId) ?? "A definir" : "A definir"} winner={item.winnerParticipantId === item.participantBId && !!item.winnerParticipantId} />
                {item.score ? <p className="text-xs text-muted-foreground">{item.score}</p> : null}
                {item.canEdit && !item.bye && item.participantAId && item.participantBId ? (
                  <button type="button" className="text-left text-xs font-medium text-primary" onClick={() => setEditing(item.id)}>
                    {item.score ? "Corrigir" : "Lançar resultado"}
                  </button>
                ) : null}
              </article>
            ))}
          </div>
        ))}
      </div>
      {match?.participantAId && match.participantBId ? (
        <ResultSheet
          tournamentId={tournamentId}
          matchId={match.id}
          aId={match.participantAId}
          bId={match.participantBId}
          aName={names.get(match.participantAId) ?? "Jogador A"}
          bName={names.get(match.participantBId) ?? "Jogador B"}
          superTiebreak={category.superTiebreak ?? false}
          onClose={() => setEditing(null)}
          onSaved={(next) => { onSaved(next); setEditing(null); }}
        />
      ) : null}
    </>
  );
}

function Player({ name, winner, withdrawn }: { name: string; winner: boolean; withdrawn?: boolean }) {
  return <p className={winner ? "font-semibold break-words text-success" : "break-words"}>{name}{withdrawn ? " · Desistiu" : ""}</p>;
}

function ResultSheet({
  tournamentId,
  matchId,
  aId,
  bId,
  aName,
  bName,
  superTiebreak,
  onClose,
  onSaved,
}: {
  tournamentId: string;
  matchId: string;
  aId: string;
  bId: string;
  aName: string;
  bName: string;
  superTiebreak: boolean;
  onClose: () => void;
  onSaved: (next: TournamentDetail) => void;
}) {
  const [sets, setSets] = useState<ScoreEntry[]>([emptySet()]);
  const [winner, setWinner] = useState(aId);
  const [warning, setWarning] = useState<string | null>(null);
  const mutation = useMutation({
    mutationFn: (walkover: boolean) => saveTournamentResult(tournamentId, matchId, walkover ? "W.O." : formatScore(sets), winner, walkover),
    onSuccess: onSaved,
  });
  return (
    <div className="fixed inset-0 z-50 flex items-end bg-black/40">
      <form
        className="flex max-h-[92svh] w-full flex-col rounded-t-3xl bg-background shadow-lg"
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
          const third = sets[2];
          if (superTiebreak && third?.kind === "tiebreak") {
            const home = Number(third.home);
            const away = Number(third.away);
            const top = Math.max(home, away);
            const diff = Math.abs(home - away);
            if (top < 10 || diff < 2) {
              setWarning("Super tie-break: o vencedor precisa de 10 pontos e 2 de diferença. O resultado será salvo mesmo assim.");
            }
          }
          mutation.mutate(false);
        }}
      >
        <div className="min-h-0 flex-1 overflow-y-auto px-4 pt-4">
          <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">Resultado</p>
          <p className="mt-1 text-lg font-bold break-words">{aName}</p>
          <p className="text-sm text-muted-foreground">contra</p>
          <p className="text-lg font-bold break-words">{bName}</p>
          <div className="mt-4">
            <ScoreBuilder value={sets} onChange={setSets} large homeName={aName} awayName={bName} />
          </div>
          <label className="mt-3 grid gap-1 text-sm font-medium">Vencedor
            <select className="h-12 rounded-xl border bg-background px-3 text-base" value={winner} onChange={(event) => setWinner(event.target.value)}>
              <option value={aId}>{aName}</option>
              <option value={bId}>{bName}</option>
            </select>
          </label>
          {superTiebreak ? <p className="mt-2 text-sm text-muted-foreground">Super tie-break no 3º set: use Tiebreak e lance, por exemplo, 10 a 8.</p> : null}
          <Button type="button" variant="outline" className="mt-3 h-12" onClick={() => mutation.mutate(true)}>W.O. para {winner === aId ? aName : bName}</Button>
          {warning ? <p className="mt-2 text-sm text-warning">{warning}</p> : null}
          {mutation.isError ? <p className="mt-2 text-sm text-destructive">{mutation.error.message}</p> : null}
        </div>
        <div className="sticky bottom-0 grid grid-cols-2 gap-2 border-t bg-background p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
          <Button type="button" variant="outline" className="h-12" onClick={onClose}>Cancelar</Button>
          <Button type="submit" className="h-12" disabled={mutation.isPending}>Salvar</Button>
        </div>
      </form>
    </div>
  );
}

async function shareChampion(tournamentName: string, categoryName: string, champion: string) {
  const canvas = document.createElement("canvas");
  canvas.width = 900;
  canvas.height = 500;
  const context = canvas.getContext("2d");
  if (!context) return;
  context.fillStyle = "#14532d";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.fillStyle = "#ffffff";
  context.font = "bold 54px sans-serif";
  context.fillText(champion, 48, 220);
  context.font = "28px sans-serif";
  context.fillText(`${tournamentName} · ${categoryName}`, 48, 290);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
  if (!blob) return;
  const file = new File([blob], "campeao.png", { type: "image/png" });
  const nav = navigator as Navigator & { canShare?: (data: ShareData) => boolean };
  if (nav.share && nav.canShare?.({ files: [file] })) {
    await nav.share({ files: [file], title: `Campeão: ${champion}` });
    return;
  }
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = "campeao.png";
  link.click();
  URL.revokeObjectURL(url);
}
