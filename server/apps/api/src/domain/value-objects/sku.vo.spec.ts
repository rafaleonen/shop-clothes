import { describe, expect, it } from "vitest";
import { expectLeft, expectRight } from "@test/helpers/either";
import { Sku } from "./sku.vo";
import { InvalidValueError } from "../errors/shared.errors";

const sku = (raw: string): Sku => expectRight(Sku.of(raw));

describe("Sku", () => {
  describe("of", () => {
    it.each(["CAM-001", "ABC", "123", "A".repeat(32)])("aceita %s", (raw) => {
      expect(expectRight(Sku.of(raw)).value).toBe(raw);
    });

    it.each([
      ["minúsculas", "cam-001", "CAM-001"],
      ["espaços nas pontas", "  CAM-001 ", "CAM-001"],
      ["minúsculas e espaços", "\tcam-001\n", "CAM-001"],
    ])("normaliza %s", (_, raw, expected) => {
      expect(expectRight(Sku.of(raw)).value).toBe(expected);
    });

    it.each([
      ["vazio", ""],
      ["só espaços", "   "],
      ["curto demais", "AB"],
      ["curto demais após trim", " AB "],
      ["longo demais", "A".repeat(33)],
      ["espaço no meio", "CAM 001"],
      ["underscore", "CAM_001"],
      ["acento", "CAMISÉ"],
      ["caractere especial", "CAM#001"],
    ])("rejeita %s", (_, raw) => {
      expect(expectLeft(Sku.of(raw))).toBeInstanceOf(InvalidValueError);
    });

    it("expõe o campo inválido no erro", () => {
      expect(expectLeft(Sku.of("AB"))).toMatchObject({
        field: "Sku",
        code: "invalid_value",
      });
    });
  });

  describe("equals", () => {
    it("é igual quando o valor normalizado é igual", () => {
      expect(sku("cam-001 ").equals(sku("CAM-001"))).toBe(true);
    });

    it("é diferente quando os valores diferem", () => {
      expect(sku("CAM-001").equals(sku("CAM-002"))).toBe(false);
    });

    it("é diferente de undefined", () => {
      expect(sku("CAM-001").equals(undefined)).toBe(false);
    });
  });
});
