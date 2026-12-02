import { dehydrate, hydrate, type QueryClient } from "@tanstack/react-query";
import { kvGet, kvSet } from "@/lib/offline-queue";

const KEY = "react-query";

export async function restoreQueryCache(client: QueryClient): Promise<void> {
  try {
    const cached = await kvGet<ReturnType<typeof dehydrate>>(KEY);
    if (cached) {
      hydrate(client, cached);
    }
  } catch {
    // IndexedDB indisponível: o app segue só com a rede.
  }
}

export function watchQueryCache(client: QueryClient): void {
  let timer = 0;
  client.getQueryCache().subscribe(() => {
    window.clearTimeout(timer);
    timer = window.setTimeout(() => {
      void kvSet(KEY, dehydrate(client, { shouldDehydrateQuery: (query) => query.state.status === "success" }));
    }, 400);
  });
}
