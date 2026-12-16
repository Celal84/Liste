import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { HashRouter } from "react-router-dom";
import { App } from "./App";
import { DomainError } from "./domain/model";
import { GitHubError } from "./github/client";
import "./index.css";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      refetchOnWindowFocus: false,
      // Yetki ve iş kuralı hatalarını yeniden denemenin anlamı yok.
      retry: (count, error) =>
        !(
          error instanceof DomainError ||
          (error instanceof GitHubError &&
            error.status >= 400 &&
            error.status < 500)
        ) && count < 2,
    },
  },
});

// HashRouter: GitHub Pages gibi statik barındırmada sayfa yenilemede 404 oluşmaz.
createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <HashRouter>
        <App />
      </HashRouter>
    </QueryClientProvider>
  </StrictMode>,
);
