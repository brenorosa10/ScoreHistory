import { useMutation, useQuery } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { confirmStageImport, createTournament, listTournamentPeople, previewStageImport, type StagePreview, type TournamentCategoryInput } from "@/lib/api";
import { opponentsQueryOptions } from "@/lib/queries";

type Draft = TournamentCategoryInput & { guests: string };

const emptyCategory = (): Draft => ({
  name: "Geral",
  format: "single",
  bestOf: null,
  opponentIds: [],
  personIds: [],
  guestNames: [],
  includeSelf: false,
  shuffle: false,
  guests: "",
});

export function NewTournamentPage() {
  const navigate = useNavigate();
  const opponents = useQuery(opponentsQueryOptions({ page: 1, pageSize: 100 }));
  const people = useQuery({ queryKey: ["tournament-people"], queryFn: listTournamentPeople });
  const [name, setName] = useState("");
  const [preview, setPreview] = useState<StagePreview | null>(null);
  const [file, setFile] = useState<{ name: string; base64: string } | null>(null);
  const imported = useMutation({
    mutationFn: () => confirmStageImport(name || "Etapa importada", file?.name ?? "etapa.xlsx", file?.base64 ?? ""),
    onSuccess: (result) => void navigate({ to: "/torneios/$tournamentId", params: { tournamentId: result.id } }),
  });
  const [categories, setCategories] = useState<Draft[]>([emptyCategory()]);
  const mutation = useMutation({
    mutationFn: () =>
      createTournament({
        name,
        categories: categories.map((category) => ({
          ...category,
          guestNames: category.guests.split("\n").map((line) => line.trim()).filter(Boolean),
        })),
      }),
    onSuccess: (tournament) => void navigate({ to: "/torneios/$tournamentId", params: { tournamentId: tournament.id } }),
  });

  function patch(index: number, next: Partial<Draft>) {
    setCategories((current) => current.map((item, position) => (position === index ? { ...item, ...next } : item)));
  }

  return (
    <>
      <PageHeader title="Novo torneio" back />
      <form
        className="grid gap-4 px-4 pt-4 pb-8"
        onSubmit={(event) => {
          event.preventDefault();
          mutation.mutate();
        }}
      >
        <section className="grid gap-2 rounded-2xl border bg-card p-4">
          <h2 className="font-semibold">Importar planilha</h2>
          <input
            type="file"
            accept=".xlsx"
            onChange={(event) => {
              const selected = event.target.files?.[0];
              if (!selected) return;
              const reader = new FileReader();
              reader.onload = () => {
                const text = String(reader.result ?? "");
                const base64 = text.slice(text.indexOf(",") + 1);
                setFile({ name: selected.name, base64 });
                void previewStageImport(name, selected.name, base64).then(setPreview);
              };
              reader.readAsDataURL(selected);
            }}
          />
          {preview ? (
            <div className="grid gap-2 text-sm">
              <div className="grid grid-cols-2 gap-2">
                {[
                  ["Categorias", preview.categories],
                  ["Pessoas", preview.players],
                  ["Jogos", preview.matches],
                  ["W.O.", preview.withdrawals],
                ].map(([label, value]) => (
                  <p key={String(label)} className="rounded-xl bg-muted px-3 py-2"><span className="block text-xs text-muted-foreground">{label}</span><span className="text-lg font-semibold tabular-nums">{value}</span></p>
                ))}
              </div>
              {preview.names?.length ? <p className="text-xs text-muted-foreground">{preview.names.join(" · ")}</p> : null}
              {preview.warnings.map((warning) => <p key={warning} className="rounded-xl bg-warning/15 px-3 py-2 text-warning-foreground">{warning}</p>)}
              <Button type="button" onClick={() => imported.mutate()} disabled={imported.isPending || !file}>Confirmar</Button>
            </div>
          ) : null}
          {imported.isError ? <p className="text-sm text-destructive">{imported.error.message}</p> : null}
        </section>
        <Field label="Nome" htmlFor="name">
          <Input id="name" value={name} onChange={(event) => setName(event.target.value)} required />
        </Field>
        {categories.map((category, index) => (
          <section key={index} className="grid gap-3 rounded-2xl border bg-card p-4">
            <Field label="Categoria" htmlFor={`cat-${index}`}>
              <Input id={`cat-${index}`} value={category.name} onChange={(event) => patch(index, { name: event.target.value })} required />
            </Field>
            <Field label="Formato" htmlFor={`format-${index}`}>
              <select id={`format-${index}`} className="h-10 w-full rounded-md border bg-background px-3 text-sm" value={category.format} onChange={(event) => patch(index, { format: event.target.value as "single" | "robin" | "groups" })}>
                <option value="single">Eliminatória simples</option>
                <option value="robin">Todos contra todos</option>
                <option value="groups">Grupos + mata-mata</option>
              </select>
            </Field>
            {category.format === "groups" ? (
              <div className="grid grid-cols-2 gap-2">
                <Field label="Grupos" htmlFor={`groups-${index}`}>
                  <Input id={`groups-${index}`} inputMode="numeric" value={String(category.groupCount ?? 2)} onChange={(event) => patch(index, { groupCount: Number(event.target.value) || 1 })} />
                </Field>
                <Field label="Classificados" htmlFor={`qualify-${index}`}>
                  <Input id={`qualify-${index}`} inputMode="numeric" value={String(category.qualifyCount ?? 2)} onChange={(event) => patch(index, { qualifyCount: Number(event.target.value) || 1 })} />
                </Field>
              </div>
            ) : null}
            <label className="flex gap-2 text-sm"><input type="checkbox" checked={category.includeSelf} onChange={(event) => patch(index, { includeSelf: event.target.checked })} /> Eu participo</label>
            <label className="flex gap-2 text-sm"><input type="checkbox" checked={category.shuffle} onChange={(event) => patch(index, { shuffle: event.target.checked })} /> Sortear a ordem</label>
            <fieldset className="grid gap-2">
              <legend className="text-sm font-medium">Adversários</legend>
              {(opponents.data?.items ?? []).map((opponent) => (
                <label key={opponent.id} className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={category.opponentIds.includes(opponent.id)}
                    onChange={(event) => patch(index, { opponentIds: event.target.checked ? [...category.opponentIds, opponent.id] : category.opponentIds.filter((id) => id !== opponent.id) })}
                  />
                  {opponent.name}
                  {opponent.linked ? <span className="rounded-full bg-primary/10 px-2 text-xs text-primary">vinculado</span> : null}
                </label>
              ))}
            </fieldset>
            {(people.data ?? []).length > 0 ? (
              <fieldset className="grid gap-2">
                <legend className="text-sm font-medium">Pessoas do torneio</legend>
                {people.data?.map((person) => (
                  <label key={person.id} className="flex items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      checked={category.personIds.includes(person.id)}
                      onChange={(event) => patch(index, { personIds: event.target.checked ? [...category.personIds, person.id] : category.personIds.filter((id) => id !== person.id) })}
                    />
                    {person.name}
                  </label>
                ))}
              </fieldset>
            ) : null}
            <Field label="Cadastro rápido" htmlFor={`guests-${index}`} hint="um nome por linha, só neste torneio">
              <Textarea id={`guests-${index}`} value={category.guests} onChange={(event) => patch(index, { guests: event.target.value })} placeholder={"Ana Souza\nBruno Lima"} />
            </Field>
            {categories.length > 1 ? (
              <Button type="button" variant="outline" onClick={() => setCategories((current) => current.filter((_, position) => position !== index))}>
                Remover categoria
              </Button>
            ) : null}
          </section>
        ))}
        <Button type="button" variant="outline" onClick={() => setCategories((current) => [...current, { ...emptyCategory(), name: "" }])}>
          Adicionar categoria
        </Button>
        {mutation.isError ? <p className="text-sm text-destructive">{mutation.error.message}</p> : null}
        <Button type="submit" disabled={mutation.isPending}>Criar chave</Button>
      </form>
    </>
  );
}
