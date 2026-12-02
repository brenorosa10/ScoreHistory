import { QueryClientProvider } from "@tanstack/react-query";
import { RouterProvider } from "@tanstack/react-router";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { PwaProvider } from "@/components/pwa-provider";
import { restoreQueryCache, watchQueryCache } from "@/lib/query-persist";
import { applyTheme, getStoredTheme } from "@/lib/theme";
import { queryClient, router } from "@/router";
import "./index.css";

applyTheme(getStoredTheme());
void restoreQueryCache(queryClient).finally(() => {
  watchQueryCache(queryClient);
});

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <PwaProvider>
        <RouterProvider router={router} />
      </PwaProvider>
    </QueryClientProvider>
  </StrictMode>,
);
