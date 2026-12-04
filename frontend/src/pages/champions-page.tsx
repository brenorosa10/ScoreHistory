import { useMutation, useQuery } from "@tanstack/react-query";
import { useParams } from "@tanstack/react-router";
import { Medal, Trophy } from "lucide-react";
import { useState } from "react";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { getTournament, togglePublicTournament } from "@/lib/api";

export function ChampionsPage() {
  const { tournamentId } = useParams({ from: "/app/torneios/$tournamentId/campeoes" });
  const tournament = useQuery({ queryKey: ["tournament", tournamentId], queryFn: () => getTournament(tournamentId) });
  const [token, setToken] = useState<string | null>(null);
  const toggle = useMutation({
    mutationFn: () => togglePublicTournament(tournamentId),
    onSuccess: (result) => setToken(result.token),
  });
  const data = tournament.data;

  return (
    <>
      <PageHeader title="Quadro de campeões" back />
      <main className="grid gap-3 px-4 pt-4 pb-8">
        <header className="rounded-2xl bg-primary p-4 text-primary-foreground">
          <p className="text-xs font-semibold tracking-wide uppercase opacity-80">Etapa</p>
          <h2 className="text-2xl font-bold break-words">{data?.name ?? "Carregando…"}</h2>
        </header>
        {(data?.categories ?? []).length === 0 ? <p className="rounded-2xl border border-dashed p-6 text-center text-sm text-muted-foreground">Nenhuma categoria neste torneio.</p> : null}
        {(data?.categories ?? []).map((category) => {
          const final = category.matches.find((item) => /final/i.test(item.roundLabel) && !/semi/i.test(item.roundLabel));
          const names = new Map(category.participants.map((item) => [item.id, item.name]));
          const finalistId = final?.winnerParticipantId === final?.participantAId ? final?.participantBId : final?.winnerParticipantId === final?.participantBId ? final?.participantAId : null;
          const semis = category.matches.filter((item) => /semi/i.test(item.roundLabel));
          const semiNames = semis.flatMap((item) => [item.participantAId, item.participantBId]).map((id) => (id ? names.get(id) : null)).filter((name): name is string => !!name && name !== category.championName && name !== (finalistId ? names.get(finalistId) : null));
          return (
            <article key={category.id} className="grid gap-2 rounded-2xl border bg-card p-4">
              <p className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">{category.name}</p>
              <p className="flex items-center gap-2 text-xl font-bold break-words"><Trophy className="size-5 shrink-0 text-primary" /> {category.championName ?? "A definir"}</p>
              {finalistId ? <p className="flex items-center gap-2 text-sm text-muted-foreground"><Medal className="size-4 shrink-0" /> Finalista: {names.get(finalistId)}</p> : null}
              {semiNames.length > 0 ? <p className="text-xs text-muted-foreground">Semifinal: {semiNames.join(" · ")}</p> : null}
            </article>
          );
        })}
        {data?.isOwner ? <Button type="button" variant="outline" onClick={() => toggle.mutate()}>{token ? "Desligar link público" : "Gerar link público"}</Button> : null}
        {token ? <p className="rounded-xl bg-muted p-3 text-sm break-all">{`${window.location.origin}/publico/${token}`}</p> : null}
        {data ? <Button type="button" onClick={() => void shareBoard(data.name, data.categories.map((item) => `${item.name}: ${item.championName ?? "—"}`))}>Compartilhar quadro</Button> : null}
      </main>
    </>
  );
}

async function shareBoard(title: string, lines: string[]) {
  const canvas = document.createElement("canvas");
  canvas.width = 900;
  canvas.height = 200 + lines.length * 64;
  const context = canvas.getContext("2d");
  if (!context) return;
  context.fillStyle = "#14532d";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.fillStyle = "#ffffff";
  context.font = "bold 42px sans-serif";
  context.fillText(title, 40, 80);
  context.font = "28px sans-serif";
  lines.forEach((line, index) => context.fillText(line, 40, 160 + index * 56));
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
  if (!blob) return;
  const file = new File([blob], "campeoes.png", { type: "image/png" });
  const nav = navigator as Navigator & { canShare?: (data: ShareData) => boolean };
  if (nav.share && nav.canShare?.({ files: [file] })) {
    await nav.share({ files: [file], title });
    return;
  }
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = "campeoes.png";
  link.click();
  URL.revokeObjectURL(url);
}
