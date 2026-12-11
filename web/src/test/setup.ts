import "@testing-library/jest-dom/vitest";
import { cleanup } from "@testing-library/react";
import { afterAll, afterEach, beforeAll } from "vitest";
import { setAccessToken } from "../shared/api";
import { server } from "./server";

// Requisição sem handler falha o teste: nenhuma chamada à API passa despercebida.
beforeAll(() => server.listen({ onUnhandledFrame: "error" }));

afterEach(() => {
  cleanup();
  server.resetHandlers();
  // Os tokens são estado de módulo: um teste não pode herdar a sessão do anterior.
  setAccessToken("store", null);
  setAccessToken("admin", null);
});

afterAll(() => server.close());

// O jsdom não implementa estas APIs, que o Radix (Select, Popover) usa.
if (typeof Element !== "undefined") {
  Element.prototype.hasPointerCapture ??= () => false;
  Element.prototype.releasePointerCapture ??= () => {};
  Element.prototype.scrollIntoView ??= () => {};
}
globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
};
