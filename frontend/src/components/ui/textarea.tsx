import { cn } from "@/lib/utils";

function Textarea({ className, ...props }: React.ComponentProps<"textarea">) {
  return (
    <textarea
      data-slot="textarea"
      className={cn(
        "min-h-24 w-full min-w-0 rounded-2xl border border-input bg-card px-3.5 py-2.5 text-base shadow-[var(--shadow-card)] transition-[color,box-shadow,border-color] outline-none placeholder:text-muted-foreground/55 dark:placeholder:text-muted-foreground/50 disabled:cursor-not-allowed disabled:opacity-50 md:text-sm dark:bg-input dark:disabled:opacity-40",
        "focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50",
        "aria-invalid:border-destructive aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40",
        className,
      )}
      {...props}
    />
  );
}

export { Textarea };
