import { Link } from "@tanstack/react-router";
import { BarChart3, Briefcase, MoreHorizontal, Swords, UserRound } from "lucide-react";
import { Popover } from "radix-ui";
import { cn } from "@/lib/utils";

const items = [
  { to: "/estatisticas", label: "Estatísticas", icon: BarChart3 },
  { to: "/adversarios", label: "Adversários", icon: Swords },
  { to: "/gestao", label: "Gestão", icon: Briefcase },
  { to: "/perfil", label: "Perfil", icon: UserRound },
] as const;

export function MoreMenu({
  open,
  onOpenChange,
  active,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  active: boolean;
}) {
  return (
    <Popover.Root open={open} onOpenChange={onOpenChange} modal>
      <Popover.Trigger asChild>
        <button
          type="button"
          aria-label="Mais"
          aria-haspopup="menu"
          aria-expanded={open}
          className={cn(
            "mx-auto flex h-full w-full flex-col items-center justify-center gap-1 text-[0.68rem] font-semibold transition-colors",
            open || active ? "text-primary" : "text-muted-foreground",
          )}
        >
          <span className={cn("flex h-7 w-10 items-center justify-center rounded-full", (open || active) && "bg-primary/12")}>
            <MoreHorizontal className="size-5" aria-hidden />
          </span>
          Mais
        </button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          id="mais-menu"
          role="menu"
          aria-label="Mais"
          side="top"
          align="end"
          sideOffset={10}
          collisionPadding={12}
          className="z-50 w-52 origin-bottom-right rounded-2xl border bg-popover p-1.5 text-popover-foreground shadow-[var(--shadow-card)] outline-none data-[state=open]:animate-more-pop"
        >
          {items.map((item) => (
            <Link
              key={item.to}
              to={item.to}
              role="menuitem"
              onClick={() => onOpenChange(false)}
              className="flex min-h-11 items-center gap-3 rounded-xl px-3 text-sm font-medium hover:bg-accent focus-visible:bg-accent"
            >
              <item.icon className="size-4 text-primary" aria-hidden />
              {item.label}
            </Link>
          ))}
          <Popover.Arrow asChild>
            <span className="block size-2.5 -translate-y-1/2 rotate-45 border-r border-b bg-popover" />
          </Popover.Arrow>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
