import { describe, expect, it } from "vitest";
import { decodeCursor, encodeCursor } from "./cursor";

describe("cursor", () => {
  it("ida e volta, com acentos; Date vira ISO (o schema da rota converte de volta)", () => {
    const at = new Date("2026-01-01T10:00:00.123Z");

    expect(decodeCursor(encodeCursor({ name: "Calça", id: "x" }))).toEqual({ name: "Calça", id: "x" });
    expect(decodeCursor(encodeCursor({ placedAt: at }))).toEqual({ placedAt: at.toISOString() });
  });

  it("só caracteres seguros na URL", () => {
    expect(encodeCursor({ name: "Camiseta ~ Básica ???" })).toMatch(/^[A-Za-z0-9_-]+$/);
  });

  it.each(["", "não-é-base64", encodeCursor("x").slice(0, 2)])("%j inválido → undefined", (raw) => {
    expect(decodeCursor(raw)).toBeUndefined();
  });
});
