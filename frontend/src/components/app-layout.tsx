import { useQuery } from "@tanstack/react-query";
import { Link, Outlet, useRouterState } from "@tanstack/react-router";
import { History, Home, Plus, Swords, Trophy, UserRound } from "lucide-react";
import { pendingMatches } from "@/lib/api";
import { ExpenseSheetProvider } from "@/components/expense-sheet";
import { SyncStatus } from "@/components/sync-status";
import { cn } from "@/lib/utils";

export function AppLayout() {
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const onboarding = pathname === "/esportes";
  const onNewMatch = pathname.startsWith("/partidas/nova");
  const pending = useQuery({ queryKey: ["pending-matches"], queryFn: pendingMatches, enabled: !onboarding });
  const pendingCount = pending.data?.length ?? 0;

  return (
    <ExpenseSheetProvider>
    <div className="mx-auto min-h-svh w-full max-w-md min-w-0 overflow-x-hidden bg-background shadow-sm sm:my-6 sm:min-h-[calc(100svh-3rem)] sm:rounded-3xl sm:border">
      <div className={onboarding ? "" : "pb-28"}>
        {onboarding ? null : <SyncStatus />}
        <Outlet />
      </div>

      {onboarding ? null : <nav
        aria-label="Navegação principal"
        className="fixed inset-x-0 bottom-0 z-40 mx-auto max-w-md border-t bg-background/90 backdrop-blur-md sm:rounded-b-3xl sm:border-x"
      >
        <div className="relative grid h-16 grid-cols-6 items-center px-1 pb-[env(safe-area-inset-bottom)]">
          <NavTab to="/" label="Início" icon={Home} active={pathname === "/"} badge={pendingCount} />
          <NavTab
            to="/adversarios"
            label="Adversários"
            icon={Swords}
            active={pathname.startsWith("/adversarios")}
          />

          <div className="flex justify-center">
            <Link
              to="/partidas/nova"
              aria-label="Registrar partida"
              aria-current={onNewMatch ? "page" : undefined}
              className={cn(
                "flex size-15 -translate-y-6 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-md transition-transform active:scale-95",
                onNewMatch && "ring-4 ring-primary/25",
              )}
            >
              <Plus className="size-7" strokeWidth={2.5} />
            </Link>
          </div>

          <NavTab
            to="/torneios"
            label="Torneios"
            icon={Trophy}
            active={pathname.startsWith("/torneios")}
          />
          <NavTab
            to="/historico"
            label="Histórico"
            icon={History}
            active={
              pathname.startsWith("/historico") ||
              (pathname.startsWith("/partidas/") && !onNewMatch)
            }
          />
          <NavTab
            to="/perfil"
            label="Perfil"
            icon={UserRound}
            active={pathname.startsWith("/perfil")}
          />
        </div>
      </nav>}
    </div>
    </ExpenseSheetProvider>
  );
}

function NavTab({
  to,
  label,
  icon: Icon,
  active,
  badge = 0,
}: {
  to: "/" | "/perfil" | "/historico" | "/adversarios" | "/torneios";
  label: string;
  icon: typeof UserRound;
  active: boolean;
  badge?: number;
}) {
  return (
    <Link
      to={to}
      aria-label={label}
      aria-current={active ? "page" : undefined}
      className={cn(
        "mx-auto flex h-full w-full flex-col items-center justify-center gap-1 rounded-xl text-[0.65rem] font-medium transition-colors",
        active ? "text-primary" : "text-muted-foreground",
      )}
    >
      <span
        className={cn(
          "relative flex h-7 w-10 items-center justify-center rounded-full transition-colors",
          active && "bg-primary/12",
        )}
      >
        <Icon className="size-5" aria-hidden />
        {badge > 0 ? <span className="absolute -top-1 -right-1 grid min-w-4 place-items-center rounded-full bg-destructive px-1 text-[0.6rem] text-white">{badge}</span> : null}
      </span>
      {label}
    </Link>
  );
}
