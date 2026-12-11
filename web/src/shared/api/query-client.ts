import { QueryClient } from "@tanstack/react-query";
import { isApiError } from "./api-error";

const MAX_RETRIES = 2;

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      // Erro 4xx não melhora repetindo (o 401 já tentou o refresh no `apiRequest`).
      retry: (failureCount, error) =>
        !(isApiError(error) && error.status < 500) &&
        failureCount < MAX_RETRIES,
    },
  },
});
