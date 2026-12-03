import { QueryClient } from "@tanstack/react-query";
import {
  Outlet,
  createRootRouteWithContext,
  createRoute,
  createRouter,
  redirect,
} from "@tanstack/react-router";
import { AppLayout } from "@/components/app-layout";
import { getStoredToken } from "@/lib/api";
import { meQueryOptions } from "@/lib/queries";
import { EditMatchPage } from "@/pages/edit-match-page";
import { EditOpponentPage } from "@/pages/edit-opponent-page";
import { HomePage } from "@/pages/home-page";
import { GoalsPage } from "@/pages/goals-page";
import { HistoryPage } from "@/pages/history-page";
import { ImportMatchesPage } from "@/pages/import-matches-page";
import { LoginPage } from "@/pages/login-page";
import { MatchDetailPage } from "@/pages/match-detail-page";
import { NewMatchPage } from "@/pages/new-match-page";
import { NewOpponentPage } from "@/pages/new-opponent-page";
import { OpponentDetailPage } from "@/pages/opponent-detail-page";
import { OpponentsPage } from "@/pages/opponents-page";
import { FinancePage } from "@/pages/finance-page";
import { GestaoPage } from "@/pages/gestao-page";
import { ForgotPasswordPage } from "@/pages/forgot-password-page";
import { ResetPasswordPage } from "@/pages/reset-password-page";
import { ProfilePage } from "@/pages/profile-page";
import { NotFoundPage } from "@/pages/not-found-page";
import { RegisterPage } from "@/pages/register-page";
import { SportsOnboardingPage } from "@/pages/sports-onboarding-page";
import { StatsPage } from "@/pages/stats-page";
import { InvitePage } from "@/pages/invite-page";
import { NewTournamentPage } from "@/pages/new-tournament-page";
import { ChampionsPage } from "@/pages/champions-page";
import { CircuitPage } from "@/pages/circuit-page";
import { EditTournamentPage } from "@/pages/edit-tournament-page";
import { PublicTournamentPage } from "@/pages/public-tournament-page";
import { SchedulePage } from "@/pages/schedule-page";
import { TournamentDetailPage } from "@/pages/tournament-detail-page";
import { TournamentsPage } from "@/pages/tournaments-page";
import { NewRacketPage } from "@/pages/new-racket-page";
import { EditRacketPage } from "@/pages/edit-racket-page";

export interface RouterContext {
  queryClient: QueryClient;
}

async function ensureSession(queryClient: QueryClient) {
  const token = getStoredToken();
  if (!token) {
    return null;
  }

  const cached = queryClient.getQueryData(meQueryOptions().queryKey);
  if (typeof navigator !== "undefined" && navigator.onLine === false && cached) {
    return cached;
  }

  try {
    return await queryClient.ensureQueryData(meQueryOptions());
  } catch {
    return cached ?? null;
  }
}

const rootRoute = createRootRouteWithContext<RouterContext>()({
  component: () => <Outlet />,
});

const appRoute = createRoute({
  getParentRoute: () => rootRoute,
  id: "app",
  beforeLoad: async ({ context, location }) => {
    const user = await ensureSession(context.queryClient);
    if (!user) {
      throw redirect({ to: "/login" });
    }

    const onboarding = location.pathname === "/esportes";
    if (user.sportsConfirmed === false && !onboarding) {
      throw redirect({ to: "/esportes" });
    }
    if (user.sportsConfirmed !== false && onboarding) {
      throw redirect({ to: "/" });
    }
  },
  component: AppLayout,
});

const sportsRoute = createRoute({
  getParentRoute: () => appRoute,
  path: "/esportes",
  component: SportsOnboardingPage,
});

const indexRoute = createRoute({
  getParentRoute: () => appRoute,
  path: "/",
  component: HomePage,
});

const historyRoute = createRoute({
  getParentRoute: () => appRoute,
  path: "/historico",
  validateSearch: (
    search: Record<string, unknown>,
  ): { page?: number; filtro?: "wins" | "losses" | "draws"; esporte?: "Tênis" | "Padel" | "Beach tennis" } => {
    const page = Number(search.page);
    const next: { page?: number; filtro?: "wins" | "losses" | "draws"; esporte?: "Tênis" | "Padel" | "Beach tennis" } = {};
    if (Number.isFinite(page) && page > 0) {
      next.page = Math.floor(page);
    }
    if (search.filtro === "wins" || search.filtro === "losses" || search.filtro === "draws") {
      next.filtro = search.filtro;
    }
    if (search.esporte === "Tênis" || search.esporte === "Padel" || search.esporte === "Beach tennis") {
      next.esporte = search.esporte;
    }
    return next;
  },
  component: HistoryPage,
});

const statsRoute = createRoute({
  getParentRoute: () => appRoute,
  path: "/estatisticas",
  component: StatsPage,
});

const goalsRoute = createRoute({
  getParentRoute: () => appRoute,
  path: "/metas",
  component: GoalsPage,
});

const importMatchesRoute = createRoute({
  getParentRoute: () => appRoute,
  path: "/partidas/importar",
  component: ImportMatchesPage,
});

const financeRoute = createRoute({
  getParentRoute: () => appRoute,
  path: "/financeiro",
  component: FinancePage,
});

const gestaoRoute = createRoute({
  getParentRoute: () => appRoute,
  path: "/gestao",
  validateSearch: (search: Record<string, unknown>): { aba?: "equipamentos" | "financeiro" } => ({
    aba: search.aba === "financeiro" ? "financeiro" : search.aba === "equipamentos" ? "equipamentos" : undefined,
  }),
  component: GestaoPage,
});

const profileRoute = createRoute({
  getParentRoute: () => appRoute,
  path: "/perfil",
  component: ProfilePage,
});

const newRacketRoute = createRoute({
  getParentRoute: () => appRoute,
  path: "/gestao/raquetes/novo",
  component: NewRacketPage,
});

const editRacketRoute = createRoute({
  getParentRoute: () => appRoute,
  path: "/gestao/raquetes/$racketId/editar",
  component: EditRacketPage,
});

const opponentsRoute = createRoute({
  getParentRoute: () => appRoute,
  path: "/adversarios",
  validateSearch: (
    search: Record<string, unknown>,
  ): { page?: number; q?: string; esporte?: "Tênis" | "Padel" | "Beach tennis" } => {
    const page = Number(search.page);
    const next: { page?: number; q?: string; esporte?: "Tênis" | "Padel" | "Beach tennis" } = {};
    if (Number.isFinite(page) && page > 0) {
      next.page = Math.floor(page);
    }
    if (typeof search.q === "string" && search.q) {
      next.q = search.q;
    }
    if (search.esporte === "Tênis" || search.esporte === "Padel" || search.esporte === "Beach tennis") {
      next.esporte = search.esporte;
    }
    return next;
  },
  component: OpponentsPage,
});

const newOpponentRoute = createRoute({
  getParentRoute: () => appRoute,
  path: "/adversarios/novo",
  component: NewOpponentPage,
});

const opponentDetailRoute = createRoute({
  getParentRoute: () => appRoute,
  path: "/adversarios/$opponentId",
  validateSearch: (search: Record<string, unknown>): { page?: number } => {
    const page = Number(search.page);
    const next: { page?: number } = {};
    if (Number.isFinite(page) && page > 0) {
      next.page = Math.floor(page);
    }
    return next;
  },
  component: OpponentDetailPage,
});

const editOpponentRoute = createRoute({
  getParentRoute: () => appRoute,
  path: "/adversarios/$opponentId/editar",
  component: EditOpponentPage,
});

const newMatchRoute = createRoute({
  getParentRoute: () => appRoute,
  path: "/partidas/nova",
  component: NewMatchPage,
});

const matchDetailRoute = createRoute({
  getParentRoute: () => appRoute,
  path: "/partidas/$matchId",
  component: MatchDetailPage,
});

const editMatchRoute = createRoute({
  getParentRoute: () => appRoute,
  path: "/partidas/$matchId/editar",
  component: EditMatchPage,
});

const loginRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/login",
  validateSearch: (search: Record<string, unknown>): { voltar?: string } => ({
    voltar: typeof search.voltar === "string" && search.voltar.startsWith("/convite/") ? search.voltar : undefined,
  }),
  beforeLoad: async ({ context, search }) => {
    const user = await ensureSession(context.queryClient);
    if (user) {
      throw redirect({ to: search.voltar ?? "/" });
    }
  },
  component: LoginPage,
});

const forgotRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/esqueci-senha",
  component: ForgotPasswordPage,
});

const resetRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/redefinir-senha",
  validateSearch: (search: Record<string, unknown>): { token: string } => ({
    token: typeof search.token === "string" ? search.token : "",
  }),
  component: ResetPasswordPage,
});

const registerRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/cadastro",
  validateSearch: (search: Record<string, unknown>): { voltar?: string } => ({
    voltar: typeof search.voltar === "string" && search.voltar.startsWith("/convite/") ? search.voltar : undefined,
  }),
  beforeLoad: async ({ context, search }) => {
    const user = await ensureSession(context.queryClient);
    if (user) {
      throw redirect({ to: search.voltar ?? "/" });
    }
  },
  component: RegisterPage,
});

const inviteRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/convite/$token",
  beforeLoad: async ({ context, params }) => {
    const user = await ensureSession(context.queryClient);
    if (!user) {
      throw redirect({ to: "/login", search: { voltar: `/convite/${params.token}` } });
    }
  },
  component: InvitePage,
});

const tournamentsRoute = createRoute({
  getParentRoute: () => appRoute,
  path: "/torneios",
  component: TournamentsPage,
});

const newTournamentRoute = createRoute({
  getParentRoute: () => appRoute,
  path: "/torneios/novo",
  component: NewTournamentPage,
});

const circuitRoute = createRoute({
  getParentRoute: () => appRoute,
  path: "/circuitos/$circuitId",
  component: CircuitPage,
});

const scheduleRoute = createRoute({
  getParentRoute: () => appRoute,
  path: "/torneios/$tournamentId/programacao",
  component: SchedulePage,
});

const championsRoute = createRoute({
  getParentRoute: () => appRoute,
  path: "/torneios/$tournamentId/campeoes",
  component: ChampionsPage,
});

const publicTournamentRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/publico/$token",
  component: PublicTournamentPage,
});

const editTournamentRoute = createRoute({
  getParentRoute: () => appRoute,
  path: "/torneios/$tournamentId/editar",
  component: EditTournamentPage,
});

const tournamentDetailRoute = createRoute({
  getParentRoute: () => appRoute,
  path: "/torneios/$tournamentId",
  component: TournamentDetailPage,
});

const routeTree = rootRoute.addChildren([
  appRoute.addChildren([
    sportsRoute,
    indexRoute,
    historyRoute,
    statsRoute,
    goalsRoute,
    importMatchesRoute,
    financeRoute,
    gestaoRoute,
    profileRoute,
    newRacketRoute,
    editRacketRoute,
    opponentsRoute,
    newOpponentRoute,
    opponentDetailRoute,
    editOpponentRoute,
    newMatchRoute,
    matchDetailRoute,
    editMatchRoute,
    tournamentsRoute,
    newTournamentRoute,
    circuitRoute,
    scheduleRoute,
    championsRoute,
    editTournamentRoute,
    tournamentDetailRoute,
  ]),
  publicTournamentRoute,
  inviteRoute,
  loginRoute,
  forgotRoute,
  resetRoute,
  registerRoute,
]);

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: false,
      refetchOnWindowFocus: false,
    },
  },
});

export const router = createRouter({
  routeTree,
  context: { queryClient },
  defaultPreload: "intent",
  defaultPreloadStaleTime: 0,
  defaultNotFoundComponent: NotFoundPage,
  scrollRestoration: true,
});

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
}
