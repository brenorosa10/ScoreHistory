import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate, useParams } from "@tanstack/react-router";
import { OpponentForm, type OpponentFormValues } from "@/components/opponent-form";
import { PageHeader } from "@/components/page-header";
import { ResourceMissing } from "@/components/resource-missing";
import { Skeleton } from "@/components/ui/skeleton";
import { isNotFoundError, updateOpponent, type Opponent, type OpponentPayload } from "@/lib/api";
import { sportsOrTennis } from "@/lib/player-sports";
import { dashboardQueryKey, matchesQueryKey, opponentQueryOptions, opponentsQueryKey } from "@/lib/queries";

export function EditOpponentPage() {
  const { opponentId } = useParams({ from: "/app/adversarios/$opponentId/editar" });
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { data: opponent, isPending, isError, error } = useQuery(opponentQueryOptions(opponentId));

  const mutation = useMutation({
    mutationFn: (payload: OpponentPayload) => updateOpponent(opponentId, payload),
    onSuccess: async (updated) => {
      queryClient.setQueryData([...opponentsQueryKey, opponentId], updated);
      await queryClient.invalidateQueries({ queryKey: opponentsQueryKey });
      await queryClient.invalidateQueries({ queryKey: matchesQueryKey });
      await queryClient.invalidateQueries({ queryKey: dashboardQueryKey });
      await navigate({ to: "/adversarios", replace: true });
    },
  });

  if (isPending) {
    return (
      <>
        <PageHeader title="Editar adversário" back />
        <div className="px-4 pt-4 md:px-8">
          <Skeleton className="h-80 rounded-2xl" />
        </div>
      </>
    );
  }

  if (isError || !opponent) {
    const missing = isNotFoundError(error);
    return (
      <>
        <PageHeader title="Editar adversário" back />
        <ResourceMissing
          title={missing ? "Adversário não encontrado" : "Não foi possível carregar o adversário"}
          description={
            missing
              ? "Esse adversário não existe ou foi removido."
              : "Tente novamente em instantes."
          }
          actionTo="/adversarios"
          actionLabel="Voltar aos adversários"
        />
      </>
    );
  }

  return (
    <>
      <PageHeader title="Editar adversário" description={opponent.name} back />
      <main className="px-4 pt-4 md:px-8">
        <div className="rounded-2xl border bg-card p-4 shadow-[var(--shadow-card)]">
          <OpponentForm
            defaultValues={toFormValues(opponent)}
            ignoreId={opponent.id}
            submitLabel="Salvar alterações"
            pending={mutation.isPending}
            onSubmit={(payload) => mutation.mutate(payload)}
          />
          {mutation.isError ? (
            <p role="alert" className="mt-3 text-sm font-medium text-destructive">
              {mutation.error instanceof Error ? mutation.error.message : "Falha ao salvar."}
            </p>
          ) : null}
        </div>
      </main>
    </>
  );
}

function toFormValues(opponent: Opponent): OpponentFormValues {
  return {
    name: opponent.name,
    handedness: opponent.handedness,
    class: opponent.class ?? "",
    strengths: opponent.strengths ?? "",
    weaknesses: opponent.weaknesses ?? "",
    notes: opponent.notes ?? "",
    sports: sportsOrTennis(opponent.sports),
  };
}
