import { describe, expect, it } from "vitest";
import { expectLeft, expectRight } from "@test/helpers/either";
import { Quantity } from "./quantity.vo";
import { InvalidValueError } from "../errors/shared.errors";

const quantity = (value: number): Quantity => expectRight(Quantity.of(value));

describe("Quantity", () => {
  describe("of", () => {
    it.each([1, 2, 100, Quantity.MAX])("cria com valor %i", (value) => {
      expect(expectRight(Quantity.of(value)).value).toBe(value);
    });

    it.each([
      ["zero", 0],
      ["negativo", -1],
      ["fracionário", 1.5],
      ["NaN", Number.NaN],
      ["Infinity", Number.POSITIVE_INFINITY],
      ["acima do máximo", Quantity.MAX + 1],
    ])("rejeita valor %s", (_, value) => {
      expect(expectLeft(Quantity.of(value))).toBeInstanceOf(InvalidValueError);
    });

    it("expõe o campo inválido no erro", () => {
      expect(expectLeft(Quantity.of(0))).toMatchObject({
        field: "Quantity",
        code: "invalid_value",
      });
    });
  });

  describe("add", () => {
    it("soma as quantidades", () => {
      expect(expectRight(quantity(2).add(quantity(3))).value).toBe(5);
    });

    it("permite somar até exatamente o máximo", () => {
      const sum = quantity(Quantity.MAX - 1).add(quantity(1));
      expect(expectRight(sum).value).toBe(Quantity.MAX);
    });

    it("retorna left se a soma passar do máximo", () => {
      const sum = quantity(Quantity.MAX).add(quantity(1));
      expect(expectLeft(sum)).toMatchObject({ field: "Quantity" });
    });

    it("não altera as instâncias originais", () => {
      const a = quantity(2);
      const b = quantity(3);
      a.add(b);
      expect(a.value).toBe(2);
      expect(b.value).toBe(3);
    });
  });

  describe("restore", () => {
    it("reconstrói com o valor guardado, sem validar", () => {
      expect(Quantity.restore(3).value).toBe(3);
      expect(Quantity.restore(3).equals(quantity(3))).toBe(true);
    });
  });

  describe("equals", () => {
    it("é igual quando os valores são iguais", () => {
      expect(quantity(2).equals(quantity(2))).toBe(true);
    });

    it("é diferente quando os valores diferem", () => {
      expect(quantity(2).equals(quantity(3))).toBe(false);
    });

    it("é diferente de undefined", () => {
      expect(quantity(2).equals(undefined)).toBe(false);
    });
  });
});
