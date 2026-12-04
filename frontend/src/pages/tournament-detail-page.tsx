import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate, useParams } from "@tanstack/react-router";
import { Trophy } from "lucide-react";
import { useState } from "react";
import { ScoreBuilder } from "@/components/score-builder";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { deleteTournament, downloadStageWorkbook, getTournament, promoteParticipant, saveTournamentResult, type TournamentCategory, type TournamentDetail, type TournamentFixture } from "@/lib/api";
import { emptySet, formatScore, parseScore, scoreFieldError, suggestResult, type ScoreEntry } from "@/lib/score";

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
  const guests = category?.participants.filter((item) => item.tournamentOnly) ?? [];
  return (
    <>
      <PageHeader title={data?.name ?? "Torneio"} back />
      {tournament.isPending || !data || !category ? <p className="px-4 pt-4 text-sm text-muted-foreground">Carregando…</p> : null}
      {data && category ? (
        <main className="grid gap-5 px-4 pt-4 pb-10">
          <header className="grid gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <StatusChip status={data.status} />
              {data.startsOn ? <span className="text-sm text-muted-foreground">{formatSpan(data.startsOn, data.endsOn)}</span> : null}
              {data.sport ? <span className="text-sm text-muted-foreground">{data.sport}</span> : null}
            </div>
            <div className="flex gap-2 overflow-x-auto pb-1">
              {data.categories.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setCategoryId(item.id)}
                  className={item.id === category.id ? "shrink-0 rounded-full bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground" : "shrink-0 rounded-full bg-muted px-3 py-1.5 text-sm font-medium text-muted-foreground"}
                >
                  {item.name}
                </button>
              ))}
            </div>
            <p className="text-sm text-muted-foreground">
              {formatLabel(category)}
              {category.bestOf ? ` · melhor de ${category.bestOf}` : ""}
            </p>
            <div className="flex flex-wrap gap-2">
              {data.isOwner ? <Button asChild size="sm" variant="outline"><Link to="/torneios/$tournamentId/editar" params={{ tournamentId: data.id }}>Editar</Link></Button> : null}
              <Button asChild size="sm" variant="outline"><Link to="/torneios/$tournamentId/programacao" params={{ tournamentId: data.id }}>Programação</Link></Button>
              <Button asChild size="sm" variant="outline"><Link to="/torneios/$tournamentId/campeoes" params={{ tournamentId: data.id }}>Campeões</Link></Button>
              {data.circuitId ? <Button asChild size="sm" variant="outline"><Link to="/circuitos/$circuitId" params={{ circuitId: data.circuitId }}>Circuito</Link></Button> : null}
              {data.isOwner ? <Button size="sm" variant="outline" onClick={() => void downloadStageWorkbook(data.id)}>Exportar</Button> : null}
            </div>
          </header>
          {category.championName ? (
            <section className="grid gap-2 rounded-2xl bg-primary p-4 text-primary-foreground">
              <p className="flex items-center gap-2 text-sm font-medium"><Trophy className="size-4" /> Campeão · {category.name}</p>
              <p className="text-2xl font-bold break-words">{category.championName}</p>
              <Button type="button" variant="secondary" className="w-fit" onClick={() => void shareChampion(data.name, category.name, category.championName ?? "")}>Compartilhar</Button>
            </section>
          ) : null}
          {data.isOwner && guests.length > 0 ? (
            <section className="grid gap-2 rounded-2xl border bg-card p-3">
              <h2 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">Só neste torneio</h2>
              {guests.map((item) => (
                <div key={item.id} className="flex items-center justify-between gap-2 text-sm">
                  <span className="min-w-0 break-words">{item.name}</span>
                  <button type="button" className="shrink-0 text-xs font-medium text-primary" onClick={() => void promoteParticipant(data.id, item.id).then((next) => queryClient.setQueryData(["tournament", tournamentId], next))}>
                    Adicionar aos adversários
                  </button>
                </div>
              ))}
            </section>
          ) : null}
          {category.format === "robin" && category.standings ? <Standings rows={category.standings} qualify={0} /> : null}
          {category.format === "groups" ? <Groups category={category} /> : null}
          <Bracket
            tournamentId={data.id}
            category={category.format === "groups" ? { ...category, matches: category.matches.filter((item) => item.phase === "knockout" || item.round >= 100) } : category}
            onSaved={(next) => queryClient.setQueryData(["tournament", tournamentId], next)}
            title={category.format === "groups" ? "Mata-mata" : "Chave"}
          />
          {category.matches.length === 0 ? <p className="rounded-2xl border border-dashed p-6 text-center text-sm text-muted-foreground">A chave desta categoria ainda está vazia.</p> : null}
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

function StatusChip({ status }: { status: string }) {
  const finished = status === "finished";
  return (
    <span className={finished ? "rounded-full bg-success/15 px-2.5 py-0.5 text-xs font-semibold text-success" : "rounded-full bg-warning/20 px-2.5 py-0.5 text-xs font-semibold text-warning-foreground"}>
      {finished ? "Finalizado" : "Em andamento"}
    </span>
  );
}

function formatLabel(category: TournamentCategory) {
  if (category.format === "groups") return `Grupos + mata-mata · ${category.groupCount ?? 2} grupos`;
  if (category.format === "single") return "Eliminatória simples";
  return "Todos contra todos";
}

function formatSpan(start?: string | null, end?: string | null) {
  const a = start ? formatDay(start) : "";
  const b = end ? formatDay(end) : "";
  return b && b !== a ? `${a} – ${b}` : a;
}

function formatDay(value: string) {
  const [year, month, day] = value.slice(0, 10).split("-");
  return day && month && year ? `${day}/${month}/${year}` : value;
}

function Standings({ rows, qualify }: { rows: NonNullable<TournamentCategory["standings"]>; qualify: number }) {
  return (
    <div className="overflow-x-auto rounded-2xl border bg-card">
      <table className="w-full min-w-[20rem] text-left text-xs">
        <thead className="bg-muted text-muted-foreground">
          <tr>
            {["", "Jogador", "V", "S", "Games"].map((label) => (
              <th key={label || "pos"} className={label === "Jogador" ? "sticky left-0 bg-muted px-2 py-2 font-medium" : "px-2 py-2 font-medium"}>{label}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, index) => {
            const qualified = qualify > 0 && index < qualify;
            return (
              <tr key={row.id} className={qualified ? "border-t bg-success/10" : "border-t"}>
                <td className="px-2 py-2 tabular-nums text-muted-foreground">{index + 1}</td>
                <td className={qualified ? "sticky left-0 bg-success/10 px-2 py-2 font-medium" : "sticky left-0 bg-card px-2 py-2 font-medium"}>{row.name}</td>
                <td className="px-2 py-2 font-semibold text-success">{row.wins}</td>
                <td className="px-2 py-2 tabular-nums">{row.sets}</td>
                <td className="px-2 py-2 tabular-nums">{row.games}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function Groups({ category }: { category: TournamentCategory }) {
  const names = new Map(category.participants.map((item) => [item.id, item.name]));
  const games = category.matches.filter((item) => item.phase === "group" || /^grupo/i.test(item.roundLabel));
  const labels = [...new Set(games.map((item) => item.roundLabel || "Grupo"))];
  if (games.length === 0) return null;
  return (
    <section className="grid gap-4">
      <h2 className="text-sm font-semibold">Grupos</h2>
      {labels.map((label) => {
        const rows = games.filter((item) => (item.roundLabel || "Grupo") === label);
        return (
          <div key={label} className="grid gap-2">
            <h3 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">{label}</h3>
            <Standings rows={groupTable(rows, names)} qualify={category.qualifyCount ?? 2} />
            <ul className="grid gap-2">
              {rows.map((item) => (
                <li key={item.id} className="rounded-xl border bg-card px-3 py-2 text-sm">
                  <span className="text-xs font-semibold text-primary">{item.gameNumber ? `JG${item.gameNumber}` : "Jogo"}</span>
                  <p className="break-words">{side(names, item.participantAId)} x {item.bye ? "BYE" : side(names, item.participantBId)}</p>
                  {item.score ? <p className="text-xs text-muted-foreground">{item.walkover ? "W.O." : item.score}</p> : null}
                </li>
              ))}
            </ul>
          </div>
        );
      })}
    </section>
  );
}

function groupTable(matches: TournamentFixture[], names: Map<string, string>) {
  const rows = new Map<string, { id: string; name: string; played: number; wins: number; losses: number; setsFor: number; setsAgainst: number; gamesFor: number; gamesAgainst: number; points: number }>();
  function row(id?: string | null) {
    if (!id) return null;
    const current = rows.get(id) ?? { id, name: names.get(id) ?? "Jogador", played: 0, wins: 0, losses: 0, setsFor: 0, setsAgainst: 0, gamesFor: 0, gamesAgainst: 0, points: 0 };
    rows.set(id, current);
    return current;
  }
  for (const match of matches) {
    const a = row(match.participantAId);
    const b = row(match.participantBId);
    if (!a || !b || !match.score || match.walkover) {
      if (a && b && match.winnerParticipantId) {
        a.played += 1;
        b.played += 1;
        if (match.winnerParticipantId === a.id) { a.wins += 1; a.points += 1; b.losses += 1; }
        else { b.wins += 1; b.points += 1; a.losses += 1; }
      }
      continue;
    }
    const sets = parseScore(match.score);
    let setsA = 0;
    let setsB = 0;
    let gamesA = 0;
    let gamesB = 0;
    for (const set of sets) {
      const home = Number(set.home);
      const away = Number(set.away);
      if (Number.isNaN(home) || Number.isNaN(away) || (home === 0 && away === 0)) continue;
      gamesA += home;
      gamesB += away;
      if (home > away) setsA += 1;
      else if (away > home) setsB += 1;
    }
    a.played += 1;
    b.played += 1;
    a.setsFor += setsA;
    a.setsAgainst += setsB;
    b.setsFor += setsB;
    b.setsAgainst += setsA;
    a.gamesFor += gamesA;
    a.gamesAgainst += gamesB;
    b.gamesFor += gamesB;
    b.gamesAgainst += gamesA;
    if (match.winnerParticipantId === a.id) { a.wins += 1; a.points += 1; b.losses += 1; }
    else if (match.winnerParticipantId === b.id) { b.wins += 1; b.points += 1; a.losses += 1; }
  }
  return [...rows.values()]
    .sort((left, right) => right.wins - left.wins || (right.setsFor - right.setsAgainst) - (left.setsFor - left.setsAgainst) || (right.gamesFor - right.gamesAgainst) - (left.gamesFor - left.gamesAgainst) || left.name.localeCompare(right.name))
    .map((item) => ({ ...item, sets: `${item.setsFor - item.setsAgainst}`, games: `${item.gamesFor - item.gamesAgainst}` }));
}

function Bracket({ tournamentId, category, onSaved, title = "Chave" }: { tournamentId: string; category: TournamentCategory; onSaved: (next: TournamentDetail) => void; title?: string }) {
  const names = new Map(category.participants.map((item) => [item.id, item.name]));
  const matches = category.format === "groups" && title === "Chave"
    ? category.matches.filter((item) => item.phase !== "group" && !/^grupo/i.test(item.roundLabel))
    : category.matches;
  const rounds = [...new Set(matches.map((item) => item.round))];
  const [editing, setEditing] = useState<string | null>(null);
  const match = matches.find((item) => item.id === editing);
  if (matches.length === 0) return null;
  return (
    <section className="grid gap-2">
      <h2 className="text-sm font-semibold">{title}</h2>
      <div className="flex gap-3 overflow-x-auto pb-2">
        {rounds.map((round, roundIndex) => {
          const column = matches.filter((item) => item.round === round);
          const last = roundIndex === rounds.length - 1;
          return (
            <div key={round} className="relative grid w-56 shrink-0 content-start gap-3">
              <h3 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">{column[0]?.roundLabel}</h3>
              {column.map((item) => {
                const finalSlot = last && /final/i.test(item.roundLabel) && !/semi/i.test(item.roundLabel);
                return (
                  <article key={item.id} className={finalSlot ? "relative grid gap-1 rounded-xl border-2 border-primary bg-primary/10 p-2.5 text-sm" : "relative grid gap-1 rounded-xl border bg-card p-2.5 text-sm"}>
                    {!last ? <span aria-hidden className="absolute top-1/2 -right-3 h-px w-3 bg-border" /> : null}
                    {!last ? <span aria-hidden className="absolute top-1/4 -right-3 h-1/2 border-r border-border" /> : null}
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[0.65rem] font-semibold text-primary">{item.gameNumber ? `JG${item.gameNumber}` : "Jogo"}</span>
                      {item.score ? <span className="text-[0.65rem] font-medium tabular-nums text-muted-foreground">{item.walkover ? "W.O." : item.score}</span> : null}
                    </div>
                    <Player name={side(names, item.participantAId)} winner={item.winnerParticipantId === item.participantAId && !!item.winnerParticipantId} withdrawn={category.participants.find((person) => person.id === item.participantAId)?.withdrawn} />
                    <Player name={item.bye ? "BYE" : side(names, item.participantBId)} winner={item.winnerParticipantId === item.participantBId && !!item.winnerParticipantId} />
                    {item.canEdit && !item.bye && item.participantAId && item.participantBId ? (
                      <button type="button" className="min-h-8 text-left text-xs font-medium text-primary" onClick={() => setEditing(item.id)}>
                        {item.score ? "Corrigir" : "Lançar resultado"}
                      </button>
                    ) : null}
                  </article>
                );
              })}
            </div>
          );
        })}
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
    </section>
  );
}

function side(names: Map<string, string>, id?: string | null) {
  return id ? names.get(id) ?? "A definir" : "A definir";
}

function Player({ name, winner, withdrawn }: { name: string; winner: boolean; withdrawn?: boolean }) {
  return <p className={winner ? "rounded-md bg-success/15 px-1.5 py-0.5 font-semibold break-words text-success" : "px-1.5 py-0.5 break-words"}>{name}{withdrawn ? " · Desistiu" : ""}</p>;
}

export function ResultSheet({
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
    <div className="fixed inset-0 z-50 flex items-end bg-black/50">
      <form
        className="flex max-h-[92svh] w-full flex-col rounded-t-3xl border-t bg-background shadow-lg"
        onSubmit={(event) => {
          event.preventDefault();
          const message = scoreFieldError(sets);
          if (message) {
            setWarning(message);
            return;
          }
          const suggested = suggestResult(sets);
          const marked = winner === aId ? "true" : "false";
          const notes: string[] = [];
          if (suggested && suggested !== "draw" && suggested !== marked) notes.push("O placar não bate com o vencedor marcado. O resultado será salvo mesmo assim.");
          const third = sets[2];
          if (superTiebreak && third?.kind === "tiebreak") {
            const home = Number(third.home);
            const away = Number(third.away);
            if (Math.max(home, away) < 10 || Math.abs(home - away) < 2) {
              notes.push("Super tie-break: o vencedor precisa de 10 pontos e 2 de diferença. O resultado será salvo mesmo assim.");
            }
          }
          setWarning(notes[0] ?? null);
          mutation.mutate(false);
        }}
      >
        <div className="min-h-0 flex-1 overflow-y-auto px-4 pt-4">
          <div className="mx-auto mb-3 h-1.5 w-12 rounded-full bg-muted" />
          <p className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">Resultado</p>
          <p className="mt-1 text-xl font-bold break-words">{aName}</p>
          <p className="text-sm text-muted-foreground">contra</p>
          <p className="text-xl font-bold break-words">{bName}</p>
          <div className="mt-4">
            <ScoreBuilder value={sets} onChange={setSets} large homeName={aName} awayName={bName} />
          </div>
          <label className="mt-3 grid gap-1 text-sm font-medium">Vencedor
            <select className="h-12 rounded-xl border bg-background px-3 text-base" value={winner} onChange={(event) => setWinner(event.target.value)}>
              <option value={aId}>{aName}</option>
              <option value={bId}>{bName}</option>
            </select>
          </label>
          {superTiebreak ? <p className="mt-2 rounded-xl bg-warning/15 px-3 py-2 text-sm text-warning-foreground">Super tie-break no 3º set: use Tiebreak e lance, por exemplo, 10 a 8.</p> : null}
          <Button type="button" variant="outline" className="mt-3 h-12 w-full" onClick={() => mutation.mutate(true)}>W.O. para {winner === aId ? aName : bName}</Button>
          {warning ? <p className="mt-2 rounded-xl bg-warning/15 px-3 py-2 text-sm text-warning-foreground">{warning}</p> : null}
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
