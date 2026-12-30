import { cn } from "@/lib/utils";

type OptionGroupProps = {
  name: string;
  options: readonly { value: string; label: string }[];
  value: string;
  onChange: (value: string) => void;
  columns?: number;
  className?: string;
};

/** Radio group rendered as tappable chips, sized for thumbs on mobile. */
export function OptionGroup({
  name,
  options,
  value,
  onChange,
  columns,
  className,
}: OptionGroupProps) {
  return (
    <div
      role="radiogroup"
      className={cn("flex flex-wrap gap-2", columns && "grid", className)}
      style={columns ? { gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` } : undefined}
    >
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={selected}
            name={name}
            onClick={() => onChange(option.value)}
            className={cn(
              "h-12 rounded-2xl border px-4 text-sm font-semibold transition-[transform,background-color,color,border-color] outline-none active:scale-[0.98]",
              "focus-visible:ring-[3px] focus-visible:ring-ring/50",
              selected
                ? "border-primary bg-primary text-primary-foreground shadow-[var(--shadow-card)]"
                : "border-input bg-card text-muted-foreground hover:bg-accent hover:text-accent-foreground",
            )}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}

type ResultToggleProps = {
  value: "true" | "false" | "draw";
  onChange: (value: "true" | "false" | "draw") => void;
};

/** Win/draw/loss switch with color feedback, the most frequent choice in the match form. */
export function ResultToggle({ value, onChange }: ResultToggleProps) {
  return (
    <div role="radiogroup" aria-label="Resultado" className="grid grid-cols-3 gap-1 rounded-2xl bg-muted p-1">
      <button
        type="button"
        role="radio"
        aria-checked={value === "true"}
        onClick={() => onChange("true")}
        className={cn(
          "h-12 rounded-xl text-sm font-semibold transition-colors outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50",
          value === "true" ? "bg-success text-success-foreground shadow-sm" : "text-muted-foreground",
        )}
      >
        Vitória
      </button>
      <button
        type="button"
        role="radio"
        aria-checked={value === "draw"}
        onClick={() => onChange("draw")}
        className={cn(
          "h-12 rounded-xl text-sm font-semibold transition-colors outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50",
          value === "draw" ? "bg-warning text-warning-foreground shadow-sm" : "text-muted-foreground",
        )}
      >
        Empate
      </button>
      <button
        type="button"
        role="radio"
        aria-checked={value === "false"}
        onClick={() => onChange("false")}
        className={cn(
          "h-12 rounded-xl text-sm font-semibold transition-colors outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50",
          value === "false" ? "bg-destructive text-destructive-foreground shadow-sm" : "text-muted-foreground",
        )}
      >
        Derrota
      </button>
    </div>
  );
}
