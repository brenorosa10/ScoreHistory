import { useQueryClient } from "@tanstack/react-query";
import { CloudOff } from "lucide-react";
import { useEffect, useState } from "react";
import { postMatch } from "@/lib/api";
import { dashboardQueryKey, matchesQueryKey } from "@/lib/queries";
import { flushMatchQueue, listQueuedMatches, subscribeOutbox } from "@/lib/offline-queue";

export function SyncStatus() {
  const queryClient = useQueryClient();
  const [pending, setPending] = useState(0);
  const [offline, setOffline] = useState(() => typeof navigator !== "undefined" && navigator.onLine === false);

  useEffect(() => {
    let cancelled = false;
    async function refresh() {
      const items = await listQueuedMatches();
      if (!cancelled) {
        setPending(items.length);
      }
    }
    void refresh();
    const unsubscribe = subscribeOutbox(() => {
      void refresh();
    });
    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, []);

  useEffect(() => {
    async function sync() {
      setOffline(navigator.onLine === false);
      if (!navigator.onLine) {
        return;
      }
      const sent = await flushMatchQueue((payload) => postMatch(payload));
      if (sent > 0) {
        await queryClient.invalidateQueries({ queryKey: matchesQueryKey });
        await queryClient.invalidateQueries({ queryKey: dashboardQueryKey });
      }
    }

    void sync();
    window.addEventListener("online", sync);
    window.addEventListener("offline", sync);
    return () => {
      window.removeEventListener("online", sync);
      window.removeEventListener("offline", sync);
    };
  }, [queryClient]);

  if (pending === 0 && !offline) {
    return null;
  }

  return (
    <p className="flex items-center gap-2 bg-amber-500/15 px-4 py-2 text-xs font-medium text-amber-950 dark:text-amber-100">
      <CloudOff className="size-3.5 shrink-0" />
      {pending > 0
        ? `${pending} ${pending === 1 ? "partida pendente" : "partidas pendentes"} de sincronização`
        : "Sem conexão. Os dados já vistos continuam disponíveis."}
    </p>
  );
}
