import { parseScore, setTone, setToneClass } from "@/lib/score";
import { cn } from "@/lib/utils";

export function ColoredScore({ score, className }: { score: string; className?: string }) {
  const entries = parseScore(score).filter((entry) => entry.home !== "" || entry.away !== "");
  if (!score.trim() || entries.length === 0) {
    return <span className={className}>–</span>;
  }

  return (
    <span className={cn("inline-flex flex-wrap items-baseline gap-x-1.5 tabular-nums", className)}>
      {entries.map((entry, index) => {
        const home = Number(entry.home);
        const away = Number(entry.away);
        const tone = setTone(home, away);
        return (
          <span key={`${entry.kind}-${index}`} className={setToneClass(tone)}>
            {entry.home}-{entry.away}
            {entry.kind === "set" && entry.tbHome && entry.tbAway ? (
              <span className="ml-0.5 text-[0.7em] opacity-80">
                ({entry.tbHome}-{entry.tbAway})
              </span>
            ) : null}
          </span>
        );
      })}
    </span>
  );
}
