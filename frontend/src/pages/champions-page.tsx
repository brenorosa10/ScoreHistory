import { useMutation, useQuery } from "@tanstack/react-query";
import { useParams } from "@tanstack/react-router";
import { Trophy } from "lucide-react";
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
      <main className="grid gap-3 px-4 pt-4">
        <h2 className="text-lg font-bold">{data?.name}</h2>
        {(data?.categories ?? []).map((category) => (
          <article key={category.id} className="rounded-2xl border bg-card p-4">
            <p className="text-xs font-medium text-muted-foreground uppercase">{category.name}</p>
            <p className="mt-1 flex items-center gap-2 text-xl font-bold"><Trophy className="size-5 text-primary" /> {category.championName ?? "A definir"}</p>
          </article>
        ))}
        {data?.isOwner ? <Button type="button" variant="outline" onClick={() => toggle.mutate()}>{token ? "Desligar link público" : "Link público"}</Button> : null}
        {token ? <p className="break-all text-sm">{`${window.location.origin}/publico/${token}`}</p> : null}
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
