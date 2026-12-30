import { useMutation, useQuery } from "@tanstack/react-query";
import { useNavigate, useParams } from "@tanstack/react-router";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { acceptInvite, declineInvite, getInvite } from "@/lib/api";

export function InvitePage() {
  const { token } = useParams({ from: "/convite/$token" });
  const navigate = useNavigate();
  const [importMatches, setImportMatches] = useState(true);
  const invite = useQuery({ queryKey: ["invite", token], queryFn: () => getInvite(token) });
  const accept = useMutation({
    mutationFn: () => acceptInvite(token, importMatches),
    onSuccess: () => void navigate({ to: "/adversarios" }),
  });
  const decline = useMutation({
    mutationFn: () => declineInvite(token),
    onSuccess: () => void navigate({ to: "/" }),
  });

  return (
    <main className="mx-auto grid min-h-svh w-full max-w-md content-start gap-4 px-4 py-10">
      <p className="text-xs font-semibold tracking-[0.16em] text-primary uppercase">ScoreHistory</p>
      <h1 className="text-3xl font-bold">Convite para vincular</h1>
      {invite.isPending ? <p className="text-sm text-muted-foreground">Carregando convite…</p> : null}
      {invite.isError ? <p className="text-sm text-destructive">Convite inválido ou expirado.</p> : null}
      {invite.data ? (
        <section className="grid gap-3 rounded-3xl border bg-card p-5 shadow-[var(--shadow-card)]">
          <p className="text-sm">
            <span className="font-semibold">{invite.data.inviterName}</span> convidou você para vincular o adversário{" "}
            <span className="font-semibold">{invite.data.opponentName}</span>.
          </p>
          {invite.data.status !== "open" ? (
            <p className="text-sm text-muted-foreground">Esse convite não está mais disponível.</p>
          ) : (
            <>
              <label className="flex items-start gap-2 text-sm">
                <input type="checkbox" checked={importMatches} onChange={(event) => setImportMatches(event.target.checked)} />
                Importar partidas antigas para o meu histórico, com o placar invertido.
              </label>
              {accept.isError ? <p className="text-sm text-destructive">{accept.error.message}</p> : null}
              <div className="flex gap-2">
                <Button type="button" disabled={accept.isPending} onClick={() => accept.mutate()}>
                  Aceitar
                </Button>
                <Button type="button" variant="outline" disabled={decline.isPending} onClick={() => decline.mutate()}>
                  Recusar
                </Button>
              </div>
            </>
          )}
        </section>
      ) : null}
    </main>
  );
}
