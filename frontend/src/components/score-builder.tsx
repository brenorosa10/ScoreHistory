import { Minus, Plus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  emptySet,
  emptyTiebreak,
  formatScore,
  isSetTiebreakScore,
  type ScoreEntry,
} from "@/lib/score";
import { cn } from "@/lib/utils";

type ScoreBuilderProps = {
  value: ScoreEntry[];
  onChange: (entries: ScoreEntry[]) => void;
  invalid?: boolean;
  large?: boolean;
  homeName?: string;
  awayName?: string;
};

export function ScoreBuilder({ value, onChange, invalid, large, homeName, awayName }: ScoreBuilderProps) {
  function update(index: number, patch: Partial<ScoreEntry>) {
    onChange(
      value.map((entry, position) => {
        if (position !== index) {
          return entry;
        }

        const next = { ...entry, ...patch };
        if (next.kind === "set" && !isSetTiebreakScore(next.home, next.away)) {
          delete next.tbHome;
          delete next.tbAway;
        }
        return next;
      }),
    );
  }

  function remove(index: number) {
    onChange(value.filter((_, position) => position !== index));
  }

  let setNumber = 0;

  return (
    <div
      id="sets"
      aria-invalid={invalid || undefined}
      className={cn("grid gap-2 rounded-xl", invalid && "ring-2 ring-destructive/40")}
    >
      <div className="grid gap-2">
        {value.map((entry, index) => {
          const isTiebreak = entry.kind === "tiebreak";
          if (!isTiebreak) {
            setNumber += 1;
          }
          const label = isTiebreak ? "Tiebreak" : `${setNumber}º set`;
          const unit = isTiebreak ? "pontos" : "games";
          const showSetTiebreak = !isTiebreak && isSetTiebreakScore(entry.home, entry.away);

          return (
            <div key={index} className="grid gap-2 rounded-xl bg-muted/60 p-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-medium">{label}</span>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label={`Remover ${label}`}
                  disabled={value.length === 1}
                  onClick={() => remove(index)}
                >
                  <X />
                </Button>
              </div>

              <div className="grid grid-cols-2 gap-2">
                    <ScoreSide
                      label={`${label} — seus ${unit}`}
                      caption={homeName ?? "Você"}
                      value={entry.home}
                      large={large}
                      onChange={(home) => update(index, { home })}
                    />
                    <ScoreSide
                      label={`${label} — ${unit} do adversário`}
                      caption={awayName ?? "Adversário"}
                      value={entry.away}
                      large={large}
                      onChange={(away) => update(index, { away })}
                    />
              </div>

              {showSetTiebreak ? (
                <div className="grid gap-2 border-t border-border/60 pt-2">
                  <span className="text-sm text-muted-foreground">Tie-break</span>
                  <div className="grid grid-cols-2 gap-2">
                    <ScoreSide
                      label={`${label} — seus pontos no tie-break`}
                      caption={homeName ?? "Você"}
                      value={entry.tbHome ?? ""}
                      large={large}
                      onChange={(tbHome) => update(index, { tbHome: tbHome || undefined })}
                    />
                    <ScoreSide
                      label={`${label} — pontos do adversário no tie-break`}
                      caption={awayName ?? "Adversário"}
                      value={entry.tbAway ?? ""}
                      large={large}
                      onChange={(tbAway) => update(index, { tbAway: tbAway || undefined })}
                    />
                  </div>
                </div>
              ) : null}
            </div>
          );
        })}
      </div>

      <div className="grid grid-cols-2 gap-2">
        <Button type="button" variant="outline" className="h-11" onClick={() => onChange([...value, emptySet()])}>
          <Plus />
          Set
        </Button>
        <Button
          type="button"
          variant="outline"
          className="h-11"
          onClick={() => onChange([...value, emptyTiebreak()])}
        >
          <Plus />
          Tiebreak
        </Button>
      </div>

      <p className="text-center text-sm text-muted-foreground">
        Placar: <span className="font-semibold text-foreground tabular-nums">{formatScore(value)}</span>
      </p>
    </div>
  );
}

function ScoreSide({
  label,
  caption,
  value,
  onChange,
  large,
}: {
  label: string;
  caption: string;
  value: string;
  onChange: (value: string) => void;
  large?: boolean;
}) {
  const current = /^\d+$/.test(value) ? Number(value) : 0;

  return (
    <div className="grid gap-1">
      <span className={cn("text-center text-xs font-medium break-words", large ? "text-sm" : "text-muted-foreground")}>
        {caption}
      </span>
      <div className="flex items-center justify-center gap-1">
        <Button
          type="button"
          variant="outline"
          size="icon-lg"
          className={large ? "size-14" : undefined}
          aria-label={`Diminuir ${label}`}
          disabled={current <= 0}
          onClick={() => onChange(String(Math.max(0, current - 1)))}
        >
          <Minus />
        </Button>
        <input
          aria-label={label}
          inputMode="numeric"
          pattern="[0-9]*"
          value={value}
          onChange={(event) => onChange(event.target.value.replace(/\D/g, ""))}
          onBlur={() => {
            if (value.trim() === "") {
              onChange("0");
            }
          }}
          className={cn(
            "rounded-xl border border-input bg-background text-center font-semibold tabular-nums outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50",
            large ? "h-14 w-16 text-2xl" : "h-11 w-14 text-base",
          )}
        />
        <Button
          type="button"
          variant="outline"
          size="icon-lg"
          className={large ? "size-14" : undefined}
          aria-label={`Aumentar ${label}`}
          onClick={() => onChange(String(current + 1))}
        >
          <Plus />
        </Button>
      </div>
    </div>
  );
}
