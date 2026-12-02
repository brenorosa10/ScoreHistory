import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { createGoal, deleteGoal } from "@/lib/api";
import { goalsQueryOptions, goalsQueryKey } from "@/lib/queries";

export function GoalsPage() {
  const queryClient = useQueryClient();
  const { data, isPending } = useQuery(goalsQueryOptions());
  const [metric, setMetric] = useState<"matches" | "wins">("matches");
  const [period, setPeriod] = useState<"month" | "year" | "all">("month");
  const [target, setTarget] = useState("10");
  const [title, setTitle] = useState("");
  const [error, setError] = useState<string | null>(null);

  const create = useMutation({
    mutationFn: createGoal,
    onSuccess: async () => {
      setTitle("");
      setError(null);
      await queryClient.invalidateQueries({ queryKey: goalsQueryKey });
    },
    onError: (reason: Error) => setError(reason.message),
  });

  const remove = useMutation({
    mutationFn: deleteGoal,
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: goalsQueryKey });
    },
  });

  return (
    <>
      <PageHeader title="Metas" description="Progresso e conquistas" back />
      <main className="grid gap-5 px-4 pt-4">
        <form
          className="grid gap-3 rounded-2xl border bg-card p-4 shadow-xs"
          onSubmit={(event) => {
            event.preventDefault();
            const value = Number(target);
            if (!Number.isInteger(value) || value < 1) {
              setError("Informe um número inteiro a partir de 1.");
              return;
            }
            create.mutate({ metric, period, target: value, title: title.trim() || undefined });
          }}
        >
          <Field label="Tipo" htmlFor="tipo">
            <NativeSelect id="tipo" value={metric} onChange={(event) => setMetric(event.target.value as "matches" | "wins")}>
              <option value="matches">Partidas</option>
              <option value="wins">Vitórias</option>
            </NativeSelect>
          </Field>
          <Field label="Período" htmlFor="periodo-meta">
            <NativeSelect
              id="periodo-meta"
              value={period}
              onChange={(event) => setPeriod(event.target.value as "month" | "year" | "all")}
            >
              <option value="month">Mês</option>
              <option value="year">Ano</option>
              <option value="all">Total</option>
            </NativeSelect>
          </Field>
          <Field label="Quantidade" htmlFor="quantidade">
            <Input id="quantidade" inputMode="numeric" value={target} onChange={(event) => setTarget(event.target.value)} />
          </Field>
          <Field label="Nome" htmlFor="nome-meta" hint="Opcional">
            <Input id="nome-meta" value={title} onChange={(event) => setTitle(event.target.value)} placeholder="Ex.: 8 vitórias no mês" />
          </Field>
          {error ? <p className="text-sm text-destructive">{error}</p> : null}
          <Button type="submit" disabled={create.isPending}>
            Criar meta
          </Button>
        </form>

        <section className="grid gap-2">
          <h2 className="text-base font-semibold">Suas metas</h2>
          {isPending ? <p className="text-sm text-muted-foreground">Carregando…</p> : null}
          {data && data.goals.length === 0 ? (
            <p className="text-sm text-muted-foreground">Nenhuma meta ainda. Crie a primeira acima.</p>
          ) : null}
          {data?.goals.map((goal) => {
            const ratio = Math.min(100, Math.round((goal.progress / Math.max(1, goal.target)) * 100));
            return (
              <article key={goal.id} className="grid gap-2 rounded-2xl border bg-card p-4 shadow-xs">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="font-medium">{goal.title}</p>
                    <p className="text-xs text-muted-foreground">
                      {goal.progress} de {goal.target}
                      {goal.done ? " · concluída" : ""}
                    </p>
                  </div>
                  <Button type="button" variant="ghost" size="sm" onClick={() => remove.mutate(goal.id)}>
                    Excluir
                  </Button>
                </div>
                <div className="h-2 overflow-hidden rounded-full bg-muted">
                  <div className="h-full bg-primary" style={{ width: `${ratio}%` }} />
                </div>
              </article>
            );
          })}
        </section>

        <section className="grid gap-2">
          <h2 className="text-base font-semibold">Conquistas</h2>
          {data?.achievements.map((item) => (
            <article key={item.id} className="rounded-2xl border bg-card p-4 shadow-xs">
              <p className="font-medium">{item.title}</p>
              <p className="text-sm text-muted-foreground">{item.description}</p>
              <p className="mt-1 text-xs font-medium">{item.unlocked ? "Desbloqueada" : `${item.progress} de ${item.target}`}</p>
            </article>
          ))}
        </section>
      </main>
    </>
  );
}
