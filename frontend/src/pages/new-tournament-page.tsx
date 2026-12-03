import { useMutation, useQuery } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { createTournament } from "@/lib/api";
import { opponentsQueryOptions } from "@/lib/queries";

export function NewTournamentPage() {
  const navigate = useNavigate();
  const opponents = useQuery(opponentsQueryOptions({ page: 1, pageSize: 100 }));
  const [name, setName] = useState("");
  const [format, setFormat] = useState<"single" | "robin">("single");
  const [bestOf, setBestOf] = useState<number | null>(null);
  const [includeSelf, setIncludeSelf] = useState(true);
  const [shuffle, setShuffle] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
  const mutation = useMutation({
    mutationFn: () => createTournament({ name, format, bestOf, includeSelf, shuffle, opponentIds: selected }),
    onSuccess: (tournament) => void navigate({ to: "/torneios/$tournamentId", params: { tournamentId: tournament.id } }),
  });
  const items = opponents.data?.items ?? [];

  return (
    <>
      <PageHeader title="Novo torneio" back />
      <form
        className="grid gap-4 px-4 pt-4"
        onSubmit={(event) => {
          event.preventDefault();
          mutation.mutate();
        }}
      >
        <Field label="Nome" htmlFor="name">
          <Input id="name" value={name} onChange={(event) => setName(event.target.value)} required />
        </Field>
        <Field label="Formato" htmlFor="format">
          <select id="format" className="h-10 w-full rounded-md border bg-background px-3 text-sm" value={format} onChange={(event) => setFormat(event.target.value as "single" | "robin")}>
            <option value="single">Eliminatória simples</option>
            <option value="robin">Todos contra todos</option>
          </select>
        </Field>
        <Field label="Sets" htmlFor="bestOf" hint="opcional">
          <select id="bestOf" className="h-10 w-full rounded-md border bg-background px-3 text-sm" value={bestOf ?? ""} onChange={(event) => setBestOf(event.target.value ? Number(event.target.value) : null)}>
            <option value="">Sem limite</option>
            <option value="1">1 set</option>
            <option value="3">Melhor de 3</option>
            <option value="5">Melhor de 5</option>
          </select>
        </Field>
        <label className="flex gap-2 text-sm"><input type="checkbox" checked={includeSelf} onChange={(event) => setIncludeSelf(event.target.checked)} /> Eu participo</label>
        <label className="flex gap-2 text-sm"><input type="checkbox" checked={shuffle} onChange={(event) => setShuffle(event.target.checked)} /> Sortear a ordem</label>
        <fieldset className="grid gap-2">
          <legend className="text-sm font-medium">Participantes</legend>
          {items.map((opponent) => (
            <label key={opponent.id} className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={selected.includes(opponent.id)}
                onChange={(event) => setSelected((current) => event.target.checked ? [...current, opponent.id] : current.filter((id) => id !== opponent.id))}
              />
              {opponent.name}
              {opponent.linked ? <span className="rounded-full bg-primary/10 px-2 text-xs text-primary">vinculado</span> : null}
            </label>
          ))}
        </fieldset>
        {mutation.isError ? <p className="text-sm text-destructive">{mutation.error.message}</p> : null}
        <Button type="submit" disabled={mutation.isPending}>Criar chave</Button>
      </form>
    </>
  );
}
