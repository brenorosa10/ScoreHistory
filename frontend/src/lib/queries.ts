import { keepPreviousData, queryOptions } from "@tanstack/react-query";
import {
  clearSession,
  createUser,
  getDashboardHeadToHead,
  getDashboardHeadToHeadByOpponent,
  getDashboardSummary,
  getFinance,
  listExpenses,
  listRecurringBills,
  getMatch,
  getOpponent,
  getRacket,
  getStoredToken,
  getGoals,
  getOpponentSets,
  getRecordBoard,
  getStats,
  listMatches,
  listOpponents,
  listRackets,
  login,
  me,
  storeToken,
  type ListMatchesParams,
  type ListOpponentsParams,
  type StatsQuery,
} from "@/lib/api";

export const meQueryKey = ["auth", "me"] as const;
export const opponentsQueryKey = ["opponents"] as const;
export const matchesQueryKey = ["matches"] as const;
export const dashboardQueryKey = ["dashboard"] as const;
export const racketsQueryKey = ["rackets"] as const;
export const financeQueryKey = ["finance"] as const;
export const expensesQueryKey = ["expenses"] as const;
export const recurringQueryKey = ["finance", "recurring"] as const;
export const statsQueryKey = ["stats"] as const;
export const goalsQueryKey = ["goals"] as const;

export const meQueryOptions = () =>
  queryOptions({
    queryKey: meQueryKey,
    queryFn: async () => {
      const token = getStoredToken();
      if (!token) {
        return null;
      }

      try {
        return await me(token);
      } catch {
        await clearSession();
        return null;
      }
    },
  });

export async function loginAndLoadUser(email: string, password: string) {
  const auth = await login(email, password);
  storeToken(auth.accessToken);
  return me(auth.accessToken);
}

export async function registerAndLoadUser(email: string, password: string, name: string) {
  await createUser(email, password, name);
  return loginAndLoadUser(email, password);
}

export const opponentsQueryOptions = (params: ListOpponentsParams = {}) =>
  queryOptions({
    queryKey: [...opponentsQueryKey, params] as const,
    queryFn: () => listOpponents(params),
    placeholderData: keepPreviousData,
  });

export const opponentQueryOptions = (id: string) =>
  queryOptions({
    queryKey: [...opponentsQueryKey, id] as const,
    queryFn: () => getOpponent(id),
  });

export const matchesQueryOptions = (params: ListMatchesParams = {}) =>
  queryOptions({
    queryKey: [...matchesQueryKey, params] as const,
    queryFn: () => listMatches(params),
    placeholderData: keepPreviousData,
  });

export const matchQueryOptions = (id: string) =>
  queryOptions({
    queryKey: [...matchesQueryKey, id] as const,
    queryFn: () => getMatch(id),
  });

export const dashboardSummaryQueryOptions = (sport?: string) =>
  queryOptions({
    queryKey: [...dashboardQueryKey, "summary", sport ?? "all"] as const,
    queryFn: () => getDashboardSummary(sport),
  });

export const dashboardHeadToHeadQueryOptions = () =>
  queryOptions({
    queryKey: [...dashboardQueryKey, "head-to-head"] as const,
    queryFn: getDashboardHeadToHead,
  });

export const dashboardHeadToHeadByOpponentQueryOptions = (opponentId: string, sport?: string) =>
  queryOptions({
    queryKey: [...dashboardQueryKey, "head-to-head", opponentId, sport ?? "all"] as const,
    queryFn: () => getDashboardHeadToHeadByOpponent(opponentId, sport),
    enabled: Boolean(opponentId),
  });

export const racketsQueryOptions = () =>
  queryOptions({
    queryKey: racketsQueryKey,
    queryFn: listRackets,
  });

export const racketQueryOptions = (id: string) =>
  queryOptions({
    queryKey: [...racketsQueryKey, id] as const,
    queryFn: () => getRacket(id),
  });

export const financeQueryOptions = () =>
  queryOptions({
    queryKey: financeQueryKey,
    queryFn: getFinance,
  });

export const expensesQueryOptions = () =>
  queryOptions({
    queryKey: expensesQueryKey,
    queryFn: listExpenses,
  });

export const recurringQueryOptions = () =>
  queryOptions({
    queryKey: recurringQueryKey,
    queryFn: listRecurringBills,
  });

export const statsQueryOptions = (params: StatsQuery) =>
  queryOptions({
    queryKey: [...statsQueryKey, params] as const,
    queryFn: () => getStats(params),
  });

export const recordBoardQueryOptions = (params: StatsQuery) =>
  queryOptions({
    queryKey: [...statsQueryKey, "records", params] as const,
    queryFn: () => getRecordBoard(params),
  });

export const opponentSetsQueryOptions = (opponentId: string) =>
  queryOptions({
    queryKey: [...statsQueryKey, "sets", opponentId] as const,
    queryFn: () => getOpponentSets(opponentId),
  });

export const goalsQueryOptions = () =>
  queryOptions({
    queryKey: goalsQueryKey,
    queryFn: getGoals,
  });
