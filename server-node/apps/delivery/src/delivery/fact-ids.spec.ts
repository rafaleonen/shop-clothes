import { describe, expect, it } from "vitest";
import { factId } from "./fact-ids";

const ORDER = "0193a000-0000-7000-8000-0000000000aa";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

describe("factId", () => {
  it("é um UUID v5, igual para o mesmo pedido e fato", () => {
    expect(factId(ORDER, "shipped")).toMatch(UUID);
    expect(factId(ORDER, "shipped")).toBe(factId(ORDER, "shipped"));
  });

  it("muda com o fato e com o pedido", () => {
    expect(factId(ORDER, "shipped")).not.toBe(factId(ORDER, "delivered"));
    expect(factId(ORDER, "shipped")).not.toBe(factId("0193a000-0000-7000-8000-0000000000bb", "shipped"));
  });
});
