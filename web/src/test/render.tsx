import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import { createMemoryRouter, RouterProvider, type RouteObject } from "react-router";

/** Um QueryClient por teste, sem retry (um erro aparece na hora) e sem cache entre testes. */
export function createTestQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: { retry: false, gcTime: Infinity },
      mutations: { retry: false },
    },
  });
}

function withQueryClient(queryClient: QueryClient) {
  return function Wrapper({ children }: { children: ReactNode }) {
    return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
  };
}

/** `renderHook` com QueryClientProvider; devolve também o `queryClient` para inspecionar o cache. */
export function renderQueryHook<T>(hook: () => T, queryClient = createTestQueryClient()) {
  return { queryClient, ...renderHook(hook, { wrapper: withQueryClient(queryClient) }) };
}

/**
 * Renderiza rotas num router em memória (com QueryClientProvider), começando em `path`.
 * `router.state.location` mostra para onde a tela navegou.
 */
export function renderRoutes(
  routes: RouteObject[],
  path: string,
  queryClient = createTestQueryClient(),
) {
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  const utils = render(<RouterProvider router={router} />, {
    wrapper: withQueryClient(queryClient),
  });
  return { router, queryClient, ...utils };
}
