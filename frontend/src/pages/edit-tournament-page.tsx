import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate, useParams } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  addCategoryParticipant,
  addTournamentCategory,
  deleteTournamentCategory,
  getTournament,
  listTournamentPeople,
  removeCategoryParticipant,
  reorderSeeds,
  updateTournament,
  updateTournamentCategory,
  withdrawParticipant,
} from "@/lib/api";
import { opponentsQueryOptions } from "@/lib/queries";

export function EditTournamentPage() {
  const { tournamentId } = useParams({ from: "/app/torneios/$tournamentId/editar" });
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const tournament = useQuery({ queryKey: ["tournament", tournamentId], queryFn: () => getTournament(tournamentId) });
  const opponents = useQuery(opponentsQueryOptions({ page: 1, pageSize: 100 }));
  const people = useQuery({ queryKey: ["tournament-people"], queryFn: listTournamentPeople });
  const data = tournament.data;
  const [name, setName] = useState(data?.name ?? "");
  useEffect(() => {
    if (data?.name) setName(data.name);
  }, [data?.name]);
  const refresh = async () => {
    await queryClient.invalidateQueries({ queryKey: ["tournament", tournamentId] });
  };
  const save = useMutation({
    mutationFn: () => updateTournament(tournamentId, { name, sport: data?.sport ?? undefined, surface: data?.surface ?? undefined, bestOf: data?.bestOf }),
    onSuccess: async () => {
      await refresh();
      void navigate({ to: "/torneios/$tournamentId", params: { tournamentId } });
    },
  });

  return (
    <>
      <PageHeader title="Editar torneio" back />
      {!data ? <p className="px-4 pt-4 text-sm text-muted-foreground">Carregando…</p> : null}
      {data && !data.isOwner ? <p className="px-4 pt-4 text-sm">Só quem organiza pode editar.</p> : null}
      {data?.isOwner ? (
        <main className="grid gap-4 px-4 pt-4 pb-8">
          <Field label="Nome" htmlFor="name">
            <Input id="name" value={name} onChange={(event) => setName(event.target.value)} />
          </Field>
          <p className="text-xs text-muted-foreground">Melhor de sets e formato só mudam categorias que ainda não tiveram jogo.</p>
          {save.isError ? <p className="text-sm text-destructive">{save.error.message}</p> : null}
          <Button type="button" onClick={() => save.mutate()} disabled={save.isPending}>Salvar dados</Button>
          {data.categories.map((category) => (
            <CategoryEditor
              key={category.id}
              tournamentId={data.id}
              category={category}
              opponents={opponents.data?.items ?? []}
              people={people.data ?? []}
              onChanged={refresh}
            />
          ))}
          <NewCategory tournamentId={data.id} onChanged={refresh} />
        </main>
      ) : null}
    </>
  );
}

function CategoryEditor({
  tournamentId,
  category,
  opponents,
  people,
  onChanged,
}: {
  tournamentId: string;
  category: Awaited<ReturnType<typeof getTournament>>["categories"][number];
  opponents: { id: string; name: string }[];
  people: { id: string; name: string }[];
  onChanged: () => Promise<void>;
}) {
  const [label, setLabel] = useState(category.name);
  const [format, setFormat] = useState(category.format);
  const [guest, setGuest] = useState("");
  const [opponentId, setOpponentId] = useState("");
  const [error, setError] = useState<string | null>(null);
  const started = category.matches.some((match) => match.score || (match.winnerParticipantId && !match.bye));
  const players = [...category.participants].sort((a, b) => a.seed - b.seed);

  async function run(action: () => Promise<void>) {
    setError(null);
    try {
      await action();
      await onChanged();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Não foi possível salvar.");
    }
  }

  return (
    <section className="grid gap-3 rounded-2xl border bg-card p-4">
      <h2 className="font-semibold">{category.name}</h2>
      <Input value={label} onChange={(event) => setLabel(event.target.value)} aria-label="Nome da categoria" />
      <select className="h-10 rounded-md border bg-background px-3 text-sm" value={format} onChange={(event) => setFormat(event.target.value)} disabled={started}>
        <option value="single">Eliminatória simples</option>
        <option value="robin">Todos contra todos</option>
        <option value="groups">Grupos + mata-mata</option>
      </select>
      <Button type="button" variant="outline" onClick={() => void run(() => updateTournamentCategory(tournamentId, category.id, { name: label, format, bestOf: category.bestOf }))}>Salvar categoria</Button>
      {!started ? (
        <Button type="button" variant="outline" onClick={() => { if (window.confirm("Excluir esta categoria? A chave ainda não começou.")) void run(() => deleteTournamentCategory(tournamentId, category.id)); }}>
          Excluir categoria
        </Button>
      ) : <p className="text-xs text-muted-foreground">Categoria em andamento: não dá para excluir nem trocar o formato.</p>}
      <ol className="grid gap-2">
        {players.map((player, index) => (
          <li key={player.id} className="flex items-center gap-2 rounded-xl bg-muted/60 px-3 py-2 text-sm">
            <span className="min-w-0 flex-1 break-words">{player.name}{player.withdrawn ? " · Desistiu" : ""}</span>
            {!started ? (
              <>
                <Button type="button" size="sm" variant="outline" disabled={index === 0} onClick={() => void run(async () => { const ids = players.map((item) => item.id); [ids[index - 1], ids[index]] = [ids[index], ids[index - 1]]; await reorderSeeds(tournamentId, category.id, ids); })}>Subir</Button>
                <Button type="button" size="sm" variant="outline" onClick={() => { if (window.confirm(`Remover ${player.name}? A chave será refeita.`)) void run(() => removeCategoryParticipant(tournamentId, player.id)); }}>Tirar</Button>
              </>
            ) : !player.withdrawn ? (
              <Button type="button" size="sm" variant="outline" onClick={() => {
                const annul = category.format === "robin" && window.confirm("Anular todos os jogos desta pessoa na tabela? Cancelar mantém W.O. só nos jogos restantes. O histórico já salvo não muda.");
                const mode = category.format === "single" ? "walkover" : annul ? "annul" : "walkover";
                if (category.format === "single" && !window.confirm(`${player.name} desiste. Os jogos pendentes viram W.O. para o adversário, sem partida no histórico.`)) return;
                void run(() => withdrawParticipant(tournamentId, player.id, mode));
              }}>Desistência</Button>
            ) : null}
          </li>
        ))}
      </ol>
      <Field label="Incluir adversário" htmlFor={`opp-${category.id}`}>
        <select id={`opp-${category.id}`} className="h-10 w-full rounded-md border bg-background px-3 text-sm" value={opponentId} onChange={(event) => setOpponentId(event.target.value)}>
          <option value="">Escolher</option>
          {opponents.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
          {people.map((item) => <option key={item.id} value={`person:${item.id}`}>{item.name} (pessoa)</option>)}
        </select>
      </Field>
      <Field label="Cadastro rápido" htmlFor={`guest-${category.id}`}>
        <Input id={`guest-${category.id}`} value={guest} onChange={(event) => setGuest(event.target.value)} placeholder="Nome" />
      </Field>
      <p className="text-xs text-muted-foreground">
        {started
          ? category.format === "robin"
            ? "Quem entrar agora joga contra todos que já estão na categoria."
            : "Na eliminatória, a entrada só cabe num bye da primeira rodada que ainda não avançou."
          : "Ainda não houve jogo: a chave será refeita, mantendo a ordem e colocando o novo no fim. Confirme se quiser sortear de novo."}
      </p>
      <Button type="button" variant="outline" onClick={() => void run(() => addCategoryParticipant(tournamentId, category.id, { includeSelf: true, reshuffle: false }))}>Eu participo</Button>
      <Button type="button" onClick={() => void run(async () => {
        const reshuffle = !started && window.confirm("Sortear de novo? Cancelar mantém a ordem e coloca o novo no fim.");
        if (guest.trim()) {
          await addCategoryParticipant(tournamentId, category.id, { guestName: guest.trim(), reshuffle });
          setGuest("");
          return;
        }
        if (opponentId.startsWith("person:")) {
          await addCategoryParticipant(tournamentId, category.id, { personId: opponentId.slice(7), reshuffle });
        } else if (opponentId) {
          await addCategoryParticipant(tournamentId, category.id, { opponentId, reshuffle });
        }
      })}>Incluir</Button>
      {error ? <p className="text-sm text-destructive">{error}</p> : null}
    </section>
  );
}

function NewCategory({ tournamentId, onChanged }: { tournamentId: string; onChanged: () => Promise<void> }) {
  const [name, setName] = useState("");
  const [format, setFormat] = useState<"single" | "robin" | "groups">("single");
  return (
    <section className="grid gap-2 rounded-2xl border border-dashed p-4">
      <h2 className="text-sm font-semibold">Nova categoria</h2>
      <Input value={name} onChange={(event) => setName(event.target.value)} placeholder="Masculino A" />
      <select className="h-10 rounded-md border bg-background px-3 text-sm" value={format} onChange={(event) => setFormat(event.target.value as "single" | "robin" | "groups")}>
        <option value="single">Eliminatória simples</option>
        <option value="robin">Todos contra todos</option>
        <option value="groups">Grupos + mata-mata</option>
      </select>
      <Button type="button" variant="outline" onClick={() => void addTournamentCategory(tournamentId, { name, format }).then(onChanged)}>Adicionar categoria</Button>
    </section>
  );
}
