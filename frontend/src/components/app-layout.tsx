import { useQuery } from "@tanstack/react-query";
import { Link, Outlet, useRouterState } from "@tanstack/react-router";
import {
  BarChart3,
  Briefcase,
  History,
  Home,
  MoreHorizontal,
  Plus,
  Swords,
  Trophy,
  UserRound,
} from "lucide-react";
import { useEffect, useState } from "react";
import { BrandMark } from "@/components/brand-mark";
import { pendingMatches } from "@/lib/api";
import { ExpenseSheetProvider } from "@/components/expense-sheet";
import { SyncStatus } from "@/components/sync-status";
import { cn } from "@/lib/utils";

const desktopLinks = [
  { to: "/", label: "Início", icon: Home, match: (path: string) => path === "/" },
  {
    to: "/historico",
    label: "Partidas",
    icon: History,
    match: (path: string) =>
      path.startsWith("/historico") || (path.startsWith("/partidas/") && !path.startsWith("/partidas/nova")),
  },
  {
    to: "/torneios",
    label: "Torneios",
    icon: Trophy,
    match: (path: string) => path.startsWith("/torneios") || path.startsWith("/circuitos"),
  },
  {
    to: "/estatisticas",
    label: "Estatísticas",
    icon: BarChart3,
    match: (path: string) => path.startsWith("/estatisticas") || path.startsWith("/metas"),
  },
  { to: "/adversarios", label: "Adversários", icon: Swords, match: (path: string) => path.startsWith("/adversarios") },
  {
    to: "/gestao",
    label: "Gestão",
    icon: Briefcase,
    match: (path: string) => path.startsWith("/gestao") || path.startsWith("/financeiro"),
  },
  { to: "/perfil", label: "Perfil", icon: UserRound, match: (path: string) => path.startsWith("/perfil") },
] as const;

export function AppLayout() {
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const onboarding = pathname === "/esportes";
  const onNewMatch = pathname.startsWith("/partidas/nova");
  const pending = useQuery({ queryKey: ["pending-matches"], queryFn: pendingMatches, enabled: !onboarding });
  const pendingCount = pending.data?.length ?? 0;
  const [more, setMore] = useState(false);
  const moreActive =
    pathname.startsWith("/estatisticas") ||
    pathname.startsWith("/metas") ||
    pathname.startsWith("/adversarios") ||
    pathname.startsWith("/gestao") ||
    pathname.startsWith("/financeiro") ||
    pathname.startsWith("/perfil");

  useEffect(() => {
    setMore(false);
  }, [pathname]);

  return (
    <ExpenseSheetProvider>
      <div className="min-h-svh bg-background md:grid md:grid-cols-[16rem_minmax(0,1fr)]">
        {onboarding ? null : (
          <aside className="sticky top-0 hidden h-svh flex-col border-r bg-card/90 px-4 py-6 md:flex">
            <Link to="/" className="mb-8 flex items-center gap-3 rounded-2xl px-2 py-1">
              <BrandMark className="size-10" />
              <span>
                <span className="block text-sm font-semibold">ScoreHistory</span>
                <span className="text-xs text-muted-foreground">Seu jogo, em ordem</span>
              </span>
            </Link>
            <nav aria-label="Navegação principal" className="grid gap-1">
              {desktopLinks.map((item) => (
                <SideLink key={item.to} to={item.to} label={item.label} icon={item.icon} active={item.match(pathname)} badge={item.to === "/" ? pendingCount : 0} />
              ))}
            </nav>
            <Link
              to="/partidas/nova"
              className="mt-auto flex h-12 items-center justify-center gap-2 rounded-2xl bg-primary text-sm font-semibold text-primary-foreground shadow-[var(--shadow-card)] transition-transform active:scale-[0.98]"
            >
              <Plus className="size-4" />
              Nova partida
            </Link>
          </aside>
        )}

        <div className={cn("mx-auto min-h-svh w-full max-w-5xl min-w-0", onboarding ? "" : "pb-28 md:pb-10")}>
          {onboarding ? null : <SyncStatus />}
          <Outlet />
        </div>

        {onboarding ? null : (
          <nav
            aria-label="Navegação principal"
            className="fixed inset-x-0 bottom-0 z-40 border-t bg-background/92 backdrop-blur-md md:hidden"
          >
            {more ? (
              <div className="grid gap-1 border-b bg-card px-3 py-2">
                <MoreLink to="/estatisticas" label="Estatísticas" icon={BarChart3} />
                <MoreLink to="/adversarios" label="Adversários" icon={Swords} />
                <MoreLink to="/gestao" label="Gestão" icon={Briefcase} />
                <MoreLink to="/perfil" label="Perfil" icon={UserRound} />
              </div>
            ) : null}
            <div className="relative mx-auto grid h-[4.35rem] max-w-lg grid-cols-5 items-center px-1 pb-[env(safe-area-inset-bottom)]">
              <NavTab to="/" label="Início" icon={Home} active={pathname === "/"} badge={pendingCount} />
              <NavTab
                to="/historico"
                label="Partidas"
                icon={History}
                active={pathname.startsWith("/historico") || (pathname.startsWith("/partidas/") && !onNewMatch)}
              />
              <div className="flex justify-center">
                <Link
                  to="/partidas/nova"
                  aria-label="Nova partida"
                  aria-current={onNewMatch ? "page" : undefined}
                  className={cn(
                    "flex size-14 -translate-y-5 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-[var(--shadow-card)] transition-transform active:scale-95",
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
                active={pathname.startsWith("/torneios") || pathname.startsWith("/circuitos")}
              />
              <button
                type="button"
                aria-label="Mais"
                aria-expanded={more}
                onClick={() => setMore((value) => !value)}
                className={cn(
                  "mx-auto flex h-full w-full flex-col items-center justify-center gap-1 text-[0.68rem] font-semibold transition-colors",
                  more || moreActive ? "text-primary" : "text-muted-foreground",
                )}
              >
                <span className={cn("flex h-7 w-10 items-center justify-center rounded-full", (more || moreActive) && "bg-primary/12")}>
                  <MoreHorizontal className="size-5" aria-hidden />
                </span>
                Mais
              </button>
            </div>
          </nav>
        )}
      </div>
    </ExpenseSheetProvider>
  );
}

function SideLink({
  to,
  label,
  icon: Icon,
  active,
  badge = 0,
}: {
  to: string;
  label: string;
  icon: typeof Home;
  active: boolean;
  badge?: number;
}) {
  return (
    <Link
      to={to}
      aria-current={active ? "page" : undefined}
      className={cn(
        "flex h-11 items-center gap-3 rounded-2xl px-3 text-sm font-medium transition-colors",
        active ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-accent hover:text-accent-foreground",
      )}
    >
      <Icon className="size-4" aria-hidden />
      <span className="flex-1">{label}</span>
      {badge > 0 ? (
        <span className="grid min-w-5 place-items-center rounded-full bg-destructive px-1.5 text-[0.65rem] text-white">{badge}</span>
      ) : null}
    </Link>
  );
}

function NavTab({
  to,
  label,
  icon: Icon,
  active,
  badge = 0,
}: {
  to: "/" | "/historico" | "/torneios";
  label: string;
  icon: typeof Home;
  active: boolean;
  badge?: number;
}) {
  return (
    <Link
      to={to}
      aria-label={label}
      aria-current={active ? "page" : undefined}
      className={cn(
        "mx-auto flex h-full w-full flex-col items-center justify-center gap-1 text-[0.68rem] font-semibold transition-colors",
        active ? "text-primary" : "text-muted-foreground",
      )}
    >
      <span className={cn("relative flex h-7 w-10 items-center justify-center rounded-full", active && "bg-primary/12")}>
        <Icon className="size-5" aria-hidden />
        {badge > 0 ? (
          <span className="absolute -top-1 -right-1 grid min-w-4 place-items-center rounded-full bg-destructive px-1 text-[0.6rem] text-white">
            {badge}
          </span>
        ) : null}
      </span>
      {label}
    </Link>
  );
}

function MoreLink({
  to,
  label,
  icon: Icon,
}: {
  to: "/estatisticas" | "/adversarios" | "/gestao" | "/perfil";
  label: string;
  icon: typeof Home;
}) {
  return (
    <Link to={to} className="flex items-center gap-3 rounded-2xl px-3 py-3 text-sm font-medium hover:bg-accent">
      <Icon className="size-4 text-primary" aria-hidden />
      {label}
    </Link>
  );
}
