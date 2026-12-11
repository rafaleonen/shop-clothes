import { setupServer } from "msw/node";
import { API_URL } from "../shared/api";

/**
 * Servidor do MSW, sem handlers padrão: cada teste declara as rotas que usa com
 * `server.use(...)`, e o `resetHandlers` do setup limpa depois.
 */
export const server = setupServer();

/** URL absoluta de uma rota da API, como o `apiRequest` monta (`api("/products/:id")`). */
export function api(path: string) {
  return API_URL + path;
}
