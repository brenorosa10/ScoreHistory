import * as React from "react"

import { cn } from "@/lib/utils"

function Input({ className, type, lang, ...props }: React.ComponentProps<"input">) {
  return (
    <input
      type={type}
      lang={lang ?? (type === "date" ? "pt-BR" : undefined)}
      data-slot="input"
      className={cn(
        "h-12 w-full min-w-0 rounded-2xl border border-input bg-card px-3.5 py-1 text-base text-foreground shadow-[var(--shadow-card)] transition-[color,box-shadow,border-color] outline-none selection:bg-primary selection:text-primary-foreground file:inline-flex file:h-7 file:border-0 file:bg-transparent file:text-sm file:font-medium file:text-foreground placeholder:text-muted-foreground/55 disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50 md:text-sm dark:bg-input dark:placeholder:text-muted-foreground/50 dark:disabled:opacity-40",
        "focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50",
        "aria-invalid:border-destructive aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40",
        className
      )}
      {...props}
    />
  )
}

export { Input }
