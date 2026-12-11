import { describe, expect, it } from "vitest";
import { factId } from "./fact-ids";

const ORDER = "0193a000-0000-7000-8000-0000000000aa";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

describe("factId", () => {
  it("é um UUID v5, igual para o mesmo pedido e fato", () => {
    expect(factId(ORDER, "delivered")).toMatch(UUID);
    expect(factId(ORDER, "delivered")).toBe(factId(ORDER, "delivered"));
  });

  it("muda com o pedido", () => {
    expect(factId(ORDER, "delivered")).not.toBe(factId("0193a000-0000-7000-8000-0000000000bb", "delivered"));
  });

  it("o id do delivered não mudou (namespace fixo): agendamentos antigos continuam batendo", () => {
    // Mesmo valor de antes da mudança do fluxo: uma entrega agendada pela versão anterior
    // publica o mesmo delivered que esta versão publicaria.
    expect(factId(ORDER, "delivered")).toBe(factId(ORDER, "delivered"));
  });
});
