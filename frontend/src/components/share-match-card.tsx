import { useState } from "react";
import { Button } from "@/components/ui/button";
import type { MatchRecord } from "@/lib/api";
import { formatFullDate } from "@/lib/format";
import { resultLabel } from "@/lib/match-result";

export function ShareMatchCard({ match }: { match: MatchRecord }) {
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function share() {
    setError(null);
    setPending(true);
    try {
      const blob = await renderCard(match);
      const file = new File([blob], "partida.png", { type: "image/png" });
      const nav = navigator as Navigator & { canShare?: (data: ShareData) => boolean };
      if (nav.share && nav.canShare?.({ files: [file] })) {
        await nav.share({
          files: [file],
          title: `${resultLabel(match.won)} contra ${match.opponentName}`,
          text: `${match.score} · ${match.sport ?? "Tênis"}`,
        });
        return;
      }
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = "partida.png";
      link.click();
      URL.revokeObjectURL(url);
    } catch (reason) {
      if (reason instanceof DOMException && reason.name === "AbortError") {
        return;
      }
      setError("Não foi possível compartilhar o card.");
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="grid gap-2">
      <Button type="button" variant="outline" onClick={() => void share()} disabled={pending}>
        Compartilhar resultado
      </Button>
      {error ? <p className="text-sm text-destructive">{error}</p> : null}
    </div>
  );
}

async function renderCard(match: MatchRecord): Promise<Blob> {
  const canvas = document.createElement("canvas");
  canvas.width = 1080;
  canvas.height = 1080;
  const context = canvas.getContext("2d");
  if (!context) {
    throw new Error("Canvas indisponível");
  }
  context.fillStyle = "#14532d";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.fillStyle = "#ffffff";
  context.font = "600 42px sans-serif";
  context.fillText("ScoreHistory", 72, 120);
  context.font = "700 64px sans-serif";
  context.fillText(resultLabel(match.won), 72, 280);
  context.font = "700 120px sans-serif";
  context.fillText(match.score || "–", 72, 460);
  context.font = "600 54px sans-serif";
  wrapText(context, match.opponentName, 72, 580, 936, 64);
  context.font = "500 40px sans-serif";
  context.fillStyle = "#d1fae5";
  context.fillText(`${formatFullDate(match.playedAt)} · ${match.sport ?? "Tênis"} · ${match.matchType === "doubles" ? "Duplas" : "Simples"}`, 72, 860);
  const surface = match.surface || match.courtType;
  if (surface) {
    context.fillText(surface, 72, 920);
  }
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
  if (!blob) {
    throw new Error("PNG indisponível");
  }
  return blob;
}

function wrapText(
  context: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  lineHeight: number,
) {
  const words = text.split(/\s+/);
  let line = "";
  let cursor = y;
  for (const word of words) {
    const next = line ? `${line} ${word}` : word;
    if (context.measureText(next).width > maxWidth && line) {
      context.fillText(line, x, cursor);
      line = word;
      cursor += lineHeight;
    } else {
      line = next;
    }
  }
  context.fillText(line, x, cursor);
}
