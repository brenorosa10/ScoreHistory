import { clearOfflineCache, enqueueMatch, removeQueuedMatch } from "@/lib/offline-queue";

const API_URL = import.meta.env.VITE_API_URL ?? "";
const TOKEN_KEY = "scorehistory.token";

export type AuthResponse = {
  accessToken: string;
  tokenType: string;
  expiresAtUtc: string;
  email: string;
};

export type MeResponse = {
  id: string;
  email: string;
  name: string | null;
  sports: string[];
  sportsConfirmed: boolean;
};

export type UserResponse = {
  id: string;
  email: string;
  name: string | null;
  sports?: string[];
  sportsConfirmed?: boolean;
};

export class ApiError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

export function isNotFoundError(error: unknown): boolean {
  return error instanceof ApiError && error.status === 404;
}

async function readError(response: Response, fallback: string): Promise<string> {
  if (response.status === 401 && getStoredToken()) {
    await clearSession();
  }
  const error = (await response.json().catch(() => null)) as { message?: string } | null;
  if (error?.message) {
    return error.message;
  }
  if (response.status === 429) {
    return "Muitas tentativas. Tente novamente em alguns minutos.";
  }
  return fallback;
}

export function getStoredToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}

export function storeToken(token: string): void {
  localStorage.setItem(TOKEN_KEY, token);
}

export function clearToken(): void {
  localStorage.removeItem(TOKEN_KEY);
}

export async function clearSession(): Promise<void> {
  clearToken();
  await clearOfflineCache();
}

export async function createUser(
  email: string,
  password: string,
  name: string,
): Promise<UserResponse> {
  const response = await fetch(`${API_URL}/api/users`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password, name }),
  });

  if (!response.ok) {
    throw new ApiError(await readError(response, "Não foi possível criar o usuário."), response.status);
  }

  return response.json() as Promise<UserResponse>;
}

export async function login(email: string, password: string): Promise<AuthResponse> {
  const response = await fetch(`${API_URL}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
  });

  if (!response.ok) {
    throw new ApiError(await readError(response, "Falha no login."), response.status);
  }

  return response.json() as Promise<AuthResponse>;
}

export async function me(accessToken: string): Promise<MeResponse> {
  const response = await fetch(`${API_URL}/api/auth/me`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });

  if (!response.ok) {
    if (response.status === 401) {
      await clearSession();
    }
    throw new ApiError("Sessão inválida.", response.status);
  }

  const body = (await response.json()) as MeResponse & { Sports?: unknown; sports?: unknown };
  return {
    ...body,
    sports: readSports(body),
    sportsConfirmed: body.sportsConfirmed !== false,
  };
}

function readSports(body: { sports?: unknown; Sports?: unknown }): string[] {
  const raw = body.sports ?? body.Sports;
  if (Array.isArray(raw)) {
    return raw.filter((item): item is string => typeof item === "string");
  }
  if (typeof raw === "string") {
    return raw.split(",").map((item) => item.trim()).filter(Boolean);
  }
  return [];
}

export type Opponent = {
  id: string;
  name: string;
  handedness: string;
  class: string | null;
  strengths: string | null;
  weaknesses: string | null;
  notes: string | null;
  played?: number;
  wins?: number;
  losses?: number;
  draws?: number;
  sports?: string[];
  sportStats?: SportStat[];
  linked?: boolean;
};

export type SportStat = {
  sport: string;
  played: number;
  wins: number;
  losses: number;
  draws: number;
};

export type OpponentPayload = {
  name: string;
  handedness: string;
  class: string;
  strengths?: string;
  weaknesses?: string;
  notes?: string;
  sports?: string[];
};

export type MatchRecord = {
  id: string;
  opponentId: string;
  opponentName: string;
  opponentHandedness: string;
  opponentClass?: string | null;
  playedAt: string;
  score: string;
  won: boolean | null;
  courtType: string;
  notes: string | null;
  strengths: string | null;
  weaknesses: string | null;
  opponentStrengths: string | null;
  opponentWeaknesses: string | null;
  sport?: string;
  partnerName?: string | null;
  partnerId?: string | null;
  secondOpponentName?: string | null;
  secondOpponentId?: string | null;
  racketId?: string | null;
  racketName?: string | null;
  opponentSports?: string[];
  pendingSync?: boolean;
  surface?: string | null;
  durationMinutes?: number | null;
  distanceKm?: number | null;
  calories?: number | null;
  avgHeartRate?: number | null;
  matchType?: "singles" | "doubles" | null;
  confirmationStatus?: "pending" | "confirmed" | "contested" | null;
  confirmationNote?: string | null;
  linkedMatchId?: string | null;
  tournamentName?: string | null;
  canConfirm?: boolean;
};

export type MatchPayload = {
  opponentId: string;
  score: string;
  won: boolean | null;
  courtType: string;
  playedAt?: string;
  notes?: string;
  strengths?: string;
  weaknesses?: string;
  opponentStrengths?: string;
  opponentWeaknesses?: string;
  sport?: string;
  partnerName?: string;
  partnerId?: string | null;
  secondOpponentName?: string;
  secondOpponentId?: string | null;
  racketId?: string | null;
  clientRequestId?: string;
  surface?: string | null;
  surfaceSpecified?: boolean;
  durationMinutes?: number | null;
  distanceKm?: number | null;
  calories?: number | null;
  avgHeartRate?: number | null;
  matchType?: "singles" | "doubles";
};

export const DEFAULT_PAGE_SIZE = 10;

export type PagedResult<T> = {
  items: T[];
  page: number;
  pageSize: number;
  totalCount: number;
  totalPages: number;
};

export type ListOpponentsParams = {
  page?: number;
  pageSize?: number;
  search?: string;
  sport?: string;
};

export type MatchFilter = "all" | "wins" | "losses" | "draws";

export type ListMatchesParams = {
  page?: number;
  pageSize?: number;
  filter?: MatchFilter;
  opponentId?: string;
  sport?: string;
};

export type DashboardSummary = {
  matches: number;
  wins: number;
  losses: number;
  draws?: number;
  winRate: number;
  opponents: number;
  streakCount: number | null;
  streakWon: boolean | null;
  latestMatch: {
    id: string;
    opponentName: string;
    playedAt: string;
    courtType: string;
    score: string;
    won: boolean | null;
    sport?: string;
  } | null;
  bySport?: SportSummary[];
};

export type SportSummary = {
  sport: string;
  matches: number;
  wins: number;
  losses: number;
  draws: number;
  winRate: number;
};

export type HeadToHead = {
  opponentId: string;
  name: string;
  played: number;
  wins: number;
  losses: number;
  draws?: number;
  lastScore: string;
  sport?: string;
  bySport?: SportStat[];
};

export type RacketServiceKind = "Corda" | "Overgrip" | "Grip" | "Outro";

export type RacketServiceRecord = {
  id: string;
  kind: RacketServiceKind;
  changedAt: string;
  detail: string | null;
  tensionLb: number | null;
};

export type RacketRecord = {
  id: string;
  name: string;
  sport: string;
  stringName: string | null;
  tensionLb: number | null;
  grip: string | null;
  notes: string | null;
  frameColor: string;
  stringColor: string;
  gripColor: string;
  services: RacketServiceRecord[];
  purchasePrice: number | null;
};

export type RacketServicePayload = {
  id?: string;
  kind: RacketServiceKind;
  changedAt: string;
  detail?: string | null;
  tensionLb?: number | null;
};

export type RacketPayload = {
  name: string;
  sport?: string;
  stringName?: string;
  tensionLb?: number | null;
  grip?: string;
  notes?: string;
  frameColor?: string;
  stringColor?: string;
  gripColor?: string;
  purchasePrice?: number | null;
  services?: RacketServicePayload[];
};

function authHeaders(): HeadersInit {
  const token = getStoredToken();
  return {
    "Content-Type": "application/json",
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
}

async function parseJson<T>(response: Response, fallback: string): Promise<T> {
  if (!response.ok) {
    if (response.status === 401) {
      await clearSession();
    }
    throw new ApiError(await readError(response, fallback), response.status);
  }

  return response.json() as Promise<T>;
}

function toQuery(params: Record<string, string | number | undefined>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === "") {
      continue;
    }
    search.set(key, String(value));
  }
  const query = search.toString();
  return query ? `?${query}` : "";
}

export async function listOpponents(params: ListOpponentsParams = {}): Promise<PagedResult<Opponent>> {
  const response = await fetch(
    `${API_URL}/api/opponents${toQuery({
      page: params.page ?? 1,
      pageSize: params.pageSize ?? DEFAULT_PAGE_SIZE,
      search: params.search?.trim() || undefined,
      sport: params.sport,
    })}`,
    { headers: authHeaders() },
  );
  return parseJson(response, "Não foi possível carregar os adversários.");
}

export async function createOpponent(payload: OpponentPayload): Promise<Opponent> {
  const response = await fetch(`${API_URL}/api/opponents`, {
    method: "POST",
    headers: authHeaders(),
    body: JSON.stringify(payload),
  });
  return parseJson(response, "Não foi possível cadastrar o adversário.");
}

export async function findOpponentByName(name: string, exceptId?: string): Promise<Opponent | null> {
  const response = await fetch(
    `${API_URL}/api/opponents/lookup${toQuery({
      name: name.trim(),
      exceptId,
    })}`,
    { headers: authHeaders() },
  );
  if (response.status === 204) {
    return null;
  }
  return parseJson(response, "Não foi possível verificar o nome.");
}

export async function getOpponent(id: string): Promise<Opponent> {
  const response = await fetch(`${API_URL}/api/opponents/${id}`, { headers: authHeaders() });
  return parseJson(response, "Não foi possível carregar o adversário.");
}

export async function updateOpponent(id: string, payload: OpponentPayload): Promise<Opponent> {
  const response = await fetch(`${API_URL}/api/opponents/${id}`, {
    method: "PUT",
    headers: authHeaders(),
    body: JSON.stringify(payload),
  });
  return parseJson(response, "Não foi possível atualizar o adversário.");
}

export async function listMatches(params: ListMatchesParams = {}): Promise<PagedResult<MatchRecord>> {
  const response = await fetch(
    `${API_URL}/api/matches${toQuery({
      page: params.page ?? 1,
      pageSize: params.pageSize ?? DEFAULT_PAGE_SIZE,
      filter: params.filter && params.filter !== "all" ? params.filter : undefined,
      opponentId: params.opponentId,
      sport: params.sport,
    })}`,
    { headers: authHeaders() },
  );
  return parseJson(response, "Não foi possível carregar as partidas.");
}

export async function getDashboardSummary(sport?: string): Promise<DashboardSummary> {
  const response = await fetch(`${API_URL}/api/dashboard/summary${toQuery({ sport })}`, {
    headers: authHeaders(),
  });
  return parseJson(response, "Não foi possível carregar o resumo.");
}

export async function updateMySports(sports: string[]): Promise<UserResponse> {
  const response = await fetch(`${API_URL}/api/users/me/sports`, {
    method: "PUT",
    headers: authHeaders(),
    body: JSON.stringify({ sports }),
  });
  return parseJson(response, "Não foi possível salvar os esportes.");
}

export async function getDashboardHeadToHead(): Promise<HeadToHead[]> {
  const response = await fetch(`${API_URL}/api/dashboard/head-to-head`, { headers: authHeaders() });
  return parseJson(response, "Não foi possível carregar o head to head.");
}

export async function getDashboardHeadToHeadByOpponent(
  opponentId: string,
  sport?: string,
): Promise<HeadToHead> {
  const response = await fetch(
    `${API_URL}/api/dashboard/head-to-head/${opponentId}${toQuery({ sport })}`,
    { headers: authHeaders() },
  );
  return parseJson(response, "Não foi possível carregar o confronto.");
}

export async function getMatch(id: string): Promise<MatchRecord> {
  const response = await fetch(`${API_URL}/api/matches/${id}`, { headers: authHeaders() });
  return parseJson(response, "Não foi possível carregar a partida.");
}

export async function postMatch(payload: MatchPayload): Promise<MatchRecord> {
  const response = await fetch(`${API_URL}/api/matches`, {
    method: "POST",
    headers: authHeaders(),
    body: JSON.stringify(payload),
  });
  return parseJson(response, "Não foi possível cadastrar a partida.");
}

export async function createMatch(payload: MatchPayload): Promise<MatchRecord> {
  const clientRequestId = payload.clientRequestId ?? crypto.randomUUID();
  const body = { ...payload, clientRequestId };
  try {
    if (typeof navigator !== "undefined" && navigator.onLine === false) {
      throw new TypeError("offline");
    }

    const created = await postMatch(body);
    await removeQueuedMatch(clientRequestId);
    return created;
  } catch (error) {
    if (!isNetworkFailure(error)) {
      throw error;
    }

    await enqueueMatch(body);
    return {
      id: clientRequestId,
      opponentId: body.opponentId,
      opponentName: "Pendente de sincronização",
      opponentHandedness: "Destro",
      playedAt: body.playedAt ?? new Date().toISOString(),
      score: body.score,
      won: body.won,
      courtType: body.courtType,
      notes: body.notes ?? null,
      strengths: body.strengths ?? null,
      weaknesses: body.weaknesses ?? null,
      opponentStrengths: body.opponentStrengths ?? null,
      opponentWeaknesses: body.opponentWeaknesses ?? null,
      sport: body.sport,
      partnerName: body.partnerName ?? null,
      secondOpponentName: body.secondOpponentName ?? null,
      durationMinutes: body.durationMinutes ?? null,
      distanceKm: body.distanceKm ?? null,
      calories: body.calories ?? null,
      avgHeartRate: body.avgHeartRate ?? null,
      matchType: body.matchType ?? "singles",
      pendingSync: true,
    };
  }
}

function isNetworkFailure(error: unknown): boolean {
  return error instanceof TypeError;
}

export async function updateMatch(id: string, payload: MatchPayload): Promise<MatchRecord> {
  const response = await fetch(`${API_URL}/api/matches/${id}`, {
    method: "PUT",
    headers: authHeaders(),
    body: JSON.stringify(payload),
  });
  return parseJson(response, "Não foi possível atualizar a partida.");
}

export async function restoreMatches(matches: MatchRecord[]): Promise<void> {
  const response = await fetch(`${API_URL}/api/matches/restore`, {
    method: "POST",
    headers: authHeaders(),
    body: JSON.stringify({ matches }),
  });
  if (!response.ok) {
    throw new ApiError(await readError(response, "Não foi possível desfazer a exclusão."), response.status);
  }
}

export async function deleteOpponent(id: string): Promise<void> {
  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    throw new ApiError("Conecte-se à internet para excluir o adversário.", 0);
  }

  const response = await fetch(`${API_URL}/api/opponents/${id}`, { method: "DELETE", headers: authHeaders() });
  if (!response.ok) {
    throw new ApiError(await readError(response, "Não foi possível excluir o adversário."), response.status);
  }
}

export async function deleteMatch(id: string): Promise<void> {
  const response = await fetch(`${API_URL}/api/matches/${id}`, {
    method: "DELETE",
    headers: authHeaders(),
  });
  if (!response.ok) {
    throw new ApiError(await readError(response, "Não foi possível excluir a partida."), response.status);
  }
}

export async function listRackets(): Promise<RacketRecord[]> {
  const response = await fetch(`${API_URL}/api/rackets`, { headers: authHeaders() });
  return parseJson(response, "Não foi possível carregar as raquetes.");
}

export async function getRacket(id: string): Promise<RacketRecord> {
  const response = await fetch(`${API_URL}/api/rackets/${id}`, { headers: authHeaders() });
  return parseJson(response, "Não foi possível carregar a raquete.");
}

export async function createRacket(payload: RacketPayload): Promise<RacketRecord> {
  const response = await fetch(`${API_URL}/api/rackets`, {
    method: "POST",
    headers: authHeaders(),
    body: JSON.stringify(payload),
  });
  return parseJson(response, "Não foi possível cadastrar a raquete.");
}

export async function updateRacket(id: string, payload: RacketPayload): Promise<RacketRecord> {
  const response = await fetch(`${API_URL}/api/rackets/${id}`, {
    method: "PUT",
    headers: authHeaders(),
    body: JSON.stringify(payload),
  });
  return parseJson(response, "Não foi possível atualizar a raquete.");
}

export type FinanceRacketPrice = {
  id: string;
  name: string;
  purchasePrice: number | null;
};

export type FinanceBall = {
  id: string;
  name: string | null;
  canPrice: number | null;
  lastOpenedAt: string | null;
};

export type FinanceRecord = {
  lessonPrice: number | null;
  clubPrice: number | null;
  ballCanPrice: number | null;
  stringPrice: number | null;
  overgripPrice: number | null;
  cushionGripPrice: number | null;
  ballName: string | null;
  lastBallCanOpenedAt: string | null;
  balls: FinanceBall[];
  rackets: FinanceRacketPrice[];
  openings?: BallOpeningRecord[];
};

export type BallOpeningRecord = {
  id: string;
  ballCanId: string;
  openedAt: string;
};

export type ExpenseCategoryName =
  | "Aula"
  | "Clube"
  | "Corda"
  | "Overgrip"
  | "Grip"
  | "Bolinhas"
  | "Raquete"
  | "Torneio"
  | "Outro";

export type ExpenseRecord = {
  id: string;
  occurredAt: string;
  category: ExpenseCategoryName;
  amount: number;
  racketId: string | null;
  ballCanId: string | null;
  racketServiceId: string | null;
  ballOpeningId: string | null;
  note: string | null;
};

export type ExpensePayload = {
  occurredAt: string;
  category: ExpenseCategoryName;
  amount: number;
  racketId?: string | null;
  ballCanId?: string | null;
  note?: string | null;
};

export type ReplacementKind = "Overgrip" | "Bolinhas" | "Corda" | "Grip" | "Outro";

export type ReplacementPayload = {
  kind: ReplacementKind;
  occurredAt: string;
  amount: number;
  racketId?: string | null;
  ballCanId?: string | null;
  tensionLb?: number | null;
  detail?: string | null;
  note?: string | null;
  category?: ExpenseCategoryName | null;
};

export type FinancePayload = {
  lessonPrice?: number | null;
  clubPrice?: number | null;
  ballCanPrice?: number | null;
  stringPrice?: number | null;
  overgripPrice?: number | null;
  cushionGripPrice?: number | null;
  ballName?: string | null;
  lastBallCanOpenedAt?: string | null;
  balls?: { id?: string; name?: string | null; canPrice?: number | null; lastOpenedAt?: string | null }[];
  rackets?: { id: string; purchasePrice?: number | null }[];
};

export async function getFinance(): Promise<FinanceRecord> {
  const response = await fetch(`${API_URL}/api/finance`, { headers: authHeaders() });
  const finance = await parseJson<FinanceRecord>(response, "Não foi possível carregar o financeiro.");
  return {
    ...finance,
    balls: finance.balls ?? [],
    rackets: finance.rackets ?? [],
    openings: finance.openings ?? [],
  };
}

export async function updateFinance(payload: FinancePayload): Promise<FinanceRecord> {
  const response = await fetch(`${API_URL}/api/finance`, {
    method: "PUT",
    headers: authHeaders(),
    body: JSON.stringify(payload),
  });
  const finance = await parseJson<FinanceRecord>(response, "Não foi possível salvar o financeiro.");
  return {
    ...finance,
    balls: finance.balls ?? [],
    rackets: finance.rackets ?? [],
    openings: finance.openings ?? [],
  };
}

export async function listExpenses(): Promise<ExpenseRecord[]> {
  const response = await fetch(`${API_URL}/api/finance/expenses`, { headers: authHeaders() });
  return parseJson(response, "Não foi possível carregar os gastos.");
}

export async function createExpense(payload: ExpensePayload): Promise<ExpenseRecord> {
  const response = await fetch(`${API_URL}/api/finance/expenses`, {
    method: "POST",
    headers: authHeaders(),
    body: JSON.stringify(payload),
  });
  return parseJson(response, "Não foi possível lançar o gasto.");
}

export async function updateExpense(id: string, payload: ExpensePayload): Promise<ExpenseRecord> {
  const response = await fetch(`${API_URL}/api/finance/expenses/${id}`, {
    method: "PUT",
    headers: authHeaders(),
    body: JSON.stringify(payload),
  });
  return parseJson(response, "Não foi possível salvar o gasto.");
}

export async function deleteExpense(id: string): Promise<void> {
  const response = await fetch(`${API_URL}/api/finance/expenses/${id}`, {
    method: "DELETE",
    headers: authHeaders(),
  });
  if (!response.ok) {
    throw new ApiError(await readError(response, "Não foi possível excluir o gasto."), response.status);
  }
}

export async function createReplacement(payload: ReplacementPayload): Promise<ExpenseRecord> {
  const response = await fetch(`${API_URL}/api/finance/replacements`, {
    method: "POST",
    headers: authHeaders(),
    body: JSON.stringify(payload),
  });
  return parseJson(response, "Não foi possível registrar a troca.");
}

export type StatsResponse = {
  played: number;
  wins: number;
  losses: number;
  draws: number;
  winRate: number;
  series: { label: string; at: string; played: number; wins: number; losses: number; draws: number; winRate: number }[];
};

export type StatsQuery = {
  period?: "month" | "year" | "range";
  from?: string;
  to?: string;
  sport?: string;
  surface?: string;
  matchType?: "singles" | "doubles";
};

export async function getStats(params: StatsQuery = {}): Promise<StatsResponse> {
  const response = await fetch(
    `${API_URL}/api/stats${toQuery({
      period: params.period,
      from: params.from,
      to: params.to,
      sport: params.sport,
      surface: params.surface,
      matchType: params.matchType,
    })}`,
    { headers: authHeaders() },
  );
  return parseJson(response, "Não foi possível carregar as estatísticas.");
}

export type SetHistoryItem = {
  matchId: string;
  playedAt: string;
  score: string;
  won: boolean | null;
  sport: string;
  sets: { label: string; mine: number; theirs: number; tiebreakMine?: number | null; tiebreakTheirs?: number | null }[];
};

export type OpponentRecord = {
  opponentId: string;
  name: string;
  played: number;
  wins: number;
  losses: number;
  draws: number;
};

export type RecordBoard = {
  mostWins: OpponentRecord[];
  mostLosses: OpponentRecord[];
};

export async function getRecordBoard(params: StatsQuery = {}): Promise<RecordBoard> {
  const response = await fetch(
    `${API_URL}/api/stats/records${toQuery({
      period: params.period,
      from: params.from,
      to: params.to,
      sport: params.sport,
      surface: params.surface,
      matchType: params.matchType,
    })}`,
    { headers: authHeaders() },
  );
  return parseJson(response, "Não foi possível carregar os confrontos.");
}

export async function getOpponentSets(opponentId: string): Promise<SetHistoryItem[]> {
  const response = await fetch(`${API_URL}/api/stats/opponent/${opponentId}/sets`, { headers: authHeaders() });
  return parseJson(response, "Não foi possível carregar o histórico de sets.");
}

export type GoalItem = {
  id: string;
  title: string;
  metric: "matches" | "wins";
  target: number;
  period: "month" | "year" | "all";
  progress: number;
  done: boolean;
};

export type AchievementItem = {
  id: string;
  title: string;
  description: string;
  unlocked: boolean;
  progress: number;
  target: number;
};

export async function getGoals(): Promise<{ goals: GoalItem[]; achievements: AchievementItem[] }> {
  const response = await fetch(`${API_URL}/api/goals`, { headers: authHeaders() });
  return parseJson(response, "Não foi possível carregar as metas.");
}

export async function createGoal(payload: {
  title?: string;
  metric: "matches" | "wins";
  target: number;
  period: "month" | "year" | "all";
}): Promise<GoalItem> {
  const response = await fetch(`${API_URL}/api/goals`, {
    method: "POST",
    headers: authHeaders(),
    body: JSON.stringify(payload),
  });
  return parseJson(response, "Não foi possível criar a meta.");
}

export async function deleteGoal(id: string): Promise<void> {
  const response = await fetch(`${API_URL}/api/goals/${id}`, {
    method: "DELETE",
    headers: authHeaders(),
  });
  if (!response.ok) {
    throw new ApiError(await readError(response, "Não foi possível excluir a meta."), response.status);
  }
}

export type ImportPreview = {
  committed: boolean;
  created: number;
  rows: {
    line: number;
    opponentName: string;
    opponentWillBeCreated: boolean;
    playedAt: string;
    score: string;
    result: string | null;
    sport: string;
    surface: string | null;
  }[];
  issues: { line: number; message: string }[];
};

export async function previewMatchImport(file: File): Promise<ImportPreview> {
  const body = new FormData();
  body.append("file", file);
  const token = getStoredToken();
  const response = await fetch(`${API_URL}/api/matches/import`, {
    method: "POST",
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    body,
  });
  return parseJson(response, "Não foi possível ler o arquivo.");
}

export async function commitMatchImport(file: File): Promise<ImportPreview> {
  const body = new FormData();
  body.append("file", file);
  const token = getStoredToken();
  const response = await fetch(`${API_URL}/api/matches/import?commit=true`, {
    method: "POST",
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    body,
  });
  return parseJson(response, "Não foi possível importar as partidas.");
}

export async function downloadMatchExport(kind: "csv" | "xlsx"): Promise<void> {
  const token = getStoredToken();
  const response = await fetch(`${API_URL}/api/matches/export.${kind}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (!response.ok) {
    throw new ApiError(await readError(response, "Não foi possível exportar as partidas."), response.status);
  }
  const blob = await response.blob();
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = kind === "csv" ? "partidas.csv" : "partidas.xlsx";
  link.click();
  URL.revokeObjectURL(url);
}

export async function launchFees(payload: {
  year: number;
  month: number;
  lessonAmount?: number | null;
  clubAmount?: number | null;
}): Promise<ExpenseRecord[]> {
  const response = await fetch(`${API_URL}/api/finance/fees`, {
    method: "POST",
    headers: authHeaders(),
    body: JSON.stringify(payload),
  });
  return parseJson(response, "Não foi possível lançar as mensalidades.");
}

export async function forgotPassword(email: string): Promise<string> {
  const response = await fetch(`${API_URL}/api/auth/forgot-password`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email }),
  });
  if (!response.ok) {
    throw new ApiError(await readError(response, "Não foi possível enviar o pedido."), response.status);
  }
  const body = (await response.json()) as { message?: string };
  return body.message ?? "Se o email estiver cadastrado, enviaremos um link para redefinir a senha.";
}

export async function resetPassword(token: string, newPassword: string): Promise<string> {
  const response = await fetch(`${API_URL}/api/auth/reset-password`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ token, newPassword }),
  });
  if (!response.ok) {
    throw new ApiError(await readError(response, "Não foi possível redefinir a senha."), response.status);
  }
  const body = (await response.json()) as { message?: string };
  return body.message ?? "Senha atualizada.";
}

export async function changePassword(currentPassword: string, newPassword: string): Promise<string> {
  const response = await fetch(`${API_URL}/api/auth/change-password`, {
    method: "POST",
    headers: authHeaders(),
    body: JSON.stringify({ currentPassword, newPassword }),
  });
  if (!response.ok) {
    if (response.status === 401) {
      await clearSession();
    }
    throw new ApiError(await readError(response, "Não foi possível alterar a senha."), response.status);
  }
  const body = (await response.json()) as { message?: string; accessToken?: string };
  if (body.accessToken) {
    storeToken(body.accessToken);
  }
  return body.message ?? "Senha alterada.";
}

export type RecurringBill = {
  id: string;
  label: string;
  category: ExpenseCategoryName;
  amount: number;
  dueDay: number;
  active: boolean;
  lastPaidYear: number | null;
  lastPaidMonth: number | null;
  attention: "none" | "soon" | "overdue";
  openDue: string;
};

export async function listRecurringBills(): Promise<RecurringBill[]> {
  const response = await fetch(`${API_URL}/api/finance/recurring`, { headers: authHeaders() });
  return parseJson(response, "Não foi possível carregar as despesas recorrentes.");
}

export async function createRecurringBill(payload: {
  label: string;
  category: string;
  amount: number;
  dueDay: number;
}): Promise<RecurringBill> {
  const response = await fetch(`${API_URL}/api/finance/recurring`, {
    method: "POST",
    headers: authHeaders(),
    body: JSON.stringify(payload),
  });
  return parseJson(response, "Não foi possível salvar a despesa recorrente.");
}

export async function deleteRecurringBill(id: string): Promise<void> {
  const response = await fetch(`${API_URL}/api/finance/recurring/${id}`, {
    method: "DELETE",
    headers: authHeaders(),
  });
  if (!response.ok) {
    throw new ApiError(await readError(response, "Não foi possível remover a despesa."), response.status);
  }
}

export async function payRecurringBill(id: string, year: number, month: number): Promise<ExpenseRecord> {
  const response = await fetch(`${API_URL}/api/finance/recurring/${id}/pay`, {
    method: "POST",
    headers: authHeaders(),
    body: JSON.stringify({ year, month }),
  });
  return parseJson(response, "Não foi possível marcar como pago.");
}

export async function createOpponentInvite(opponentId: string): Promise<{ token: string; path: string; expiresAt: string }> {
  const response = await fetch(`${API_URL}/api/opponents/${opponentId}/invite`, { method: "POST", headers: authHeaders() });
  return parseJson(response, "Não foi possível gerar o convite.");
}

export async function unlinkOpponent(opponentId: string): Promise<void> {
  const response = await fetch(`${API_URL}/api/opponents/${opponentId}/unlink`, { method: "POST", headers: authHeaders() });
  if (!response.ok) throw new ApiError(await readError(response, "Não foi possível desvincular."), response.status);
}

export async function getInvite(token: string): Promise<{ inviterName: string; opponentName: string; expiresAt: string; status: string }> {
  const response = await fetch(`${API_URL}/api/invites/${token}`, { headers: authHeaders() });
  return parseJson(response, "Convite inválido ou expirado.");
}

export async function acceptInvite(token: string, importMatches: boolean): Promise<void> {
  const response = await fetch(`${API_URL}/api/invites/${token}/accept`, {
    method: "POST",
    headers: authHeaders(),
    body: JSON.stringify({ importMatches }),
  });
  if (!response.ok) throw new ApiError(await readError(response, "Não foi possível aceitar o convite."), response.status);
}

export async function declineInvite(token: string): Promise<void> {
  const response = await fetch(`${API_URL}/api/invites/${token}/decline`, { method: "POST", headers: authHeaders() });
  if (!response.ok) throw new ApiError(await readError(response, "Não foi possível recusar o convite."), response.status);
}

export async function confirmMatch(id: string): Promise<MatchRecord> {
  const response = await fetch(`${API_URL}/api/matches/${id}/confirm`, { method: "POST", headers: authHeaders() });
  return parseJson(response, "Não foi possível confirmar a partida.");
}

export async function contestMatch(id: string, note: string): Promise<MatchRecord> {
  const response = await fetch(`${API_URL}/api/matches/${id}/contest`, {
    method: "POST",
    headers: authHeaders(),
    body: JSON.stringify({ note }),
  });
  return parseJson(response, "Não foi possível contestar a partida.");
}

export async function pendingMatches(): Promise<MatchRecord[]> {
  const response = await fetch(`${API_URL}/api/matches/pending`, { headers: authHeaders() });
  return parseJson(response, "Não foi possível carregar as confirmações.");
}

export type TournamentSummary = {
  id: string;
  name: string;
  sport?: string | null;
  surface?: string | null;
  status: string;
  format: string;
  startsOn?: string | null;
  endsOn?: string | null;
  championName?: string | null;
  role: "owner" | "participant";
};

export type TournamentParticipant = {
  id: string;
  name: string;
  seed: number;
  isOwner: boolean;
  linked: boolean;
  tournamentOnly: boolean;
  withdrawn?: boolean;
  withdrawalMode?: string | null;
};

export type TournamentFixture = {
  id: string;
  round: number;
  slot: number;
  roundLabel: string;
  participantAId?: string | null;
  participantBId?: string | null;
  winnerParticipantId?: string | null;
  score?: string | null;
  bye: boolean;
  walkover?: boolean;
  gameNumber?: number | null;
  scheduledOn?: string | null;
  startTime?: string | null;
  court?: string | null;
  phase?: string;
  canEdit: boolean;
};

export type TournamentStanding = {
  id: string;
  name: string;
  played: number;
  wins: number;
  losses: number;
  sets: string;
  games: string;
  points: number;
};

export type TournamentCategory = {
  id: string;
  name: string;
  format: string;
  bestOf?: number | null;
  groupCount?: number;
  qualifyCount?: number;
  superTiebreak?: boolean;
  status: string;
  championName?: string | null;
  participants: TournamentParticipant[];
  matches: TournamentFixture[];
  standings?: TournamentStanding[] | null;
};

export type TournamentDetail = {
  id: string;
  name: string;
  sport?: string | null;
  surface?: string | null;
  startsOn?: string | null;
  endsOn?: string | null;
  format: string;
  bestOf?: number | null;
  status: string;
  championName?: string | null;
  circuitId?: string | null;
  isOwner: boolean;
  categories: TournamentCategory[];
};

export type TournamentCategoryInput = {
  name: string;
  format: "single" | "robin" | "groups";
  bestOf?: number | null;
  opponentIds: string[];
  personIds: string[];
  guestNames: string[];
  includeSelf: boolean;
  shuffle: boolean;
  groupCount?: number;
  qualifyCount?: number;
};

export async function listTournaments(): Promise<TournamentSummary[]> {
  const response = await fetch(`${API_URL}/api/tournaments`, { headers: authHeaders() });
  return parseJson(response, "Não foi possível carregar os torneios.");
}

export async function getTournament(id: string): Promise<TournamentDetail> {
  const response = await fetch(`${API_URL}/api/tournaments/${id}`, { headers: authHeaders() });
  return parseJson(response, "Não foi possível carregar o torneio.");
}

export async function listTournamentPeople(): Promise<{ id: string; name: string }[]> {
  const response = await fetch(`${API_URL}/api/tournaments/people`, { headers: authHeaders() });
  return parseJson(response, "Não foi possível carregar as pessoas.");
}

export async function promoteParticipant(tournamentId: string, participantId: string): Promise<TournamentDetail> {
  const response = await fetch(`${API_URL}/api/tournaments/${tournamentId}/participants/${participantId}/opponent`, {
    method: "POST",
    headers: authHeaders(),
  });
  return parseJson(response, "Não foi possível adicionar aos adversários.");
}

export async function createTournament(payload: {
  name: string;
  sport?: string;
  surface?: string;
  startsOn?: string | null;
  endsOn?: string | null;
  categories: TournamentCategoryInput[];
}): Promise<TournamentDetail> {
  const response = await fetch(`${API_URL}/api/tournaments`, {
    method: "POST",
    headers: authHeaders(),
    body: JSON.stringify(payload),
  });
  return parseJson(response, "Não foi possível criar o torneio.");
}

export async function deleteTournament(id: string): Promise<void> {
  const response = await fetch(`${API_URL}/api/tournaments/${id}`, { method: "DELETE", headers: authHeaders() });
  if (!response.ok) throw new ApiError(await readError(response, "Não foi possível excluir o torneio."), response.status);
}

export async function updateTournament(id: string, payload: { name: string; sport?: string; surface?: string; startsOn?: string | null; endsOn?: string | null; bestOf?: number | null }): Promise<void> {
  const response = await fetch(`${API_URL}/api/tournaments/${id}`, { method: "PUT", headers: authHeaders(), body: JSON.stringify(payload) });
  if (!response.ok) throw new ApiError(await readError(response, "Não foi possível salvar o torneio."), response.status);
}

export async function addTournamentCategory(id: string, payload: { name: string; format: "single" | "robin" | "groups"; bestOf?: number | null }): Promise<void> {
  const response = await fetch(`${API_URL}/api/tournaments/${id}/categories`, { method: "POST", headers: authHeaders(), body: JSON.stringify(payload) });
  if (!response.ok) throw new ApiError(await readError(response, "Não foi possível criar a categoria."), response.status);
}

export async function updateTournamentCategory(id: string, categoryId: string, payload: { name: string; format: string; bestOf?: number | null }): Promise<void> {
  const response = await fetch(`${API_URL}/api/tournaments/${id}/categories/${categoryId}`, { method: "PUT", headers: authHeaders(), body: JSON.stringify(payload) });
  if (!response.ok) throw new ApiError(await readError(response, "Não foi possível atualizar a categoria."), response.status);
}

export async function deleteTournamentCategory(id: string, categoryId: string): Promise<void> {
  const response = await fetch(`${API_URL}/api/tournaments/${id}/categories/${categoryId}`, { method: "DELETE", headers: authHeaders() });
  if (!response.ok) throw new ApiError(await readError(response, "Não foi possível excluir a categoria."), response.status);
}

export async function addCategoryParticipant(id: string, categoryId: string, payload: { opponentId?: string; personId?: string; guestName?: string; includeSelf?: boolean; reshuffle?: boolean }): Promise<void> {
  const response = await fetch(`${API_URL}/api/tournaments/${id}/categories/${categoryId}/participants`, { method: "POST", headers: authHeaders(), body: JSON.stringify(payload) });
  if (!response.ok) throw new ApiError(await readError(response, "Não foi possível incluir o participante."), response.status);
}

export async function removeCategoryParticipant(id: string, participantId: string): Promise<void> {
  const response = await fetch(`${API_URL}/api/tournaments/${id}/participants/${participantId}`, { method: "DELETE", headers: authHeaders() });
  if (!response.ok) throw new ApiError(await readError(response, "Não foi possível remover o participante."), response.status);
}

export async function reorderSeeds(id: string, categoryId: string, ids: string[]): Promise<void> {
  const response = await fetch(`${API_URL}/api/tournaments/${id}/categories/${categoryId}/seeds`, { method: "POST", headers: authHeaders(), body: JSON.stringify({ ids }) });
  if (!response.ok) throw new ApiError(await readError(response, "Não foi possível reordenar."), response.status);
}

export async function withdrawParticipant(id: string, participantId: string, mode: "walkover" | "annul"): Promise<void> {
  const response = await fetch(`${API_URL}/api/tournaments/${id}/participants/${participantId}/withdraw`, { method: "POST", headers: authHeaders(), body: JSON.stringify({ mode }) });
  if (!response.ok) throw new ApiError(await readError(response, "Não foi possível registrar a desistência."), response.status);
}

export async function suggestSchedule(id: string): Promise<void> {
  const response = await fetch(`${API_URL}/api/tournaments/${id}/schedule/suggest`, {
    method: "POST",
    headers: authHeaders(),
    body: JSON.stringify({ courts: 2, slots: ["16:00", "18:00", "19:00", "20:00"] }),
  });
  if (!response.ok) throw new ApiError(await readError(response, "Não foi possível montar a programação."), response.status);
}

export async function togglePublicTournament(id: string): Promise<{ token: string | null }> {
  const response = await fetch(`${API_URL}/api/tournaments/${id}/public`, { method: "POST", headers: authHeaders() });
  return parseJson(response, "Não foi possível alterar o link público.");
}

export async function saveTournamentResult(id: string, matchId: string, score: string, winnerParticipantId: string, walkover = false): Promise<TournamentDetail> {
  const response = await fetch(`${API_URL}/api/tournaments/${id}/matches/${matchId}/result`, {
    method: "POST",
    headers: authHeaders(),
    body: JSON.stringify({ score, winnerParticipantId, walkover }),
  });
  return parseJson(response, "Não foi possível salvar o resultado.");
}

export type StagePreview = {
  categories: number;
  players: number;
  matches: number;
  withdrawals: number;
  warnings: string[];
  names: string[];
};

export async function previewStageImport(name: string, fileName: string, base64: string): Promise<StagePreview> {
  const response = await fetch(`${API_URL}/api/tournaments/import-preview`, {
    method: "POST",
    headers: authHeaders(),
    body: JSON.stringify({ name, fileName, base64 }),
  });
  return parseJson(response, "Não foi possível ler a planilha.");
}

export async function confirmStageImport(name: string, fileName: string, base64: string): Promise<{ id: string }> {
  const response = await fetch(`${API_URL}/api/tournaments/import`, {
    method: "POST",
    headers: authHeaders(),
    body: JSON.stringify({ name, fileName, base64 }),
  });
  return parseJson(response, "Não foi possível importar a etapa.");
}

export async function downloadStageWorkbook(id: string): Promise<void> {
  const response = await fetch(`${API_URL}/api/tournaments/${id}/export.xlsx`, { headers: authHeaders() });
  if (!response.ok) {
    if (response.status === 401) await clearSession();
    throw new ApiError("Não foi possível exportar a planilha.", response.status);
  }
  const blob = await response.blob();
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = "etapa.xlsx";
  link.click();
  URL.revokeObjectURL(url);
}

export type CircuitBoard = {
  id: string;
  name: string;
  etapas: { id: string; name: string; stageOrder: number }[];
  categories: { name: string; rows: { name: string; points: number[]; total: number; titles: number; finals: number }[] }[];
};

export async function getCircuit(id: string): Promise<CircuitBoard> {
  const response = await fetch(`${API_URL}/api/circuits/${id}`, { headers: authHeaders() });
  return parseJson(response, "Não foi possível carregar o circuito.");
}
