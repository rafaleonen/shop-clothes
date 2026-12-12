import { describe, expect, it } from "vitest";
import { expectLeft, expectRight } from "@test/helpers/either";
import { StockLevel } from "./stock-level.vo";
import { Quantity } from "./quantity.vo";
import { InvalidValueError } from "../errors/shared.errors";

const level = (value: number): StockLevel => expectRight(StockLevel.of(value));
const qty = (value: number): Quantity => expectRight(Quantity.of(value));

describe("StockLevel", () => {
  describe("of", () => {
    it.each([0, 1, 100, Number.MAX_SAFE_INTEGER])("aceita %i", (value) => {
      expect(expectRight(StockLevel.of(value)).value).toBe(value);
    });

    it.each([
      ["negativo", -1],
      ["fracionário", 1.5],
      ["NaN", Number.NaN],
      ["Infinity", Number.POSITIVE_INFINITY],
      ["acima do inteiro seguro", Number.MAX_SAFE_INTEGER + 1],
    ])("rejeita %s", (_, value) => {
      const error = expectLeft(StockLevel.of(value));
      expect(error).toBeInstanceOf(InvalidValueError);
      expect(error).toMatchObject({
        field: "StockLevel",
        code: "invalid_value",
      });
    });
  });

  describe("zero", () => {
    it("tem valor 0", () => {
      expect(StockLevel.zero().value).toBe(0);
    });
  });

  describe("restore", () => {
    it("reconstrói com o valor exato", () => {
      expect(StockLevel.restore(42).value).toBe(42);
    });
  });

  describe("covers", () => {
    it.each([
      [10, 5, true],
      [10, 10, true],
      [10, 11, false],
      [0, 1, false],
    ])("saldo %i cobre %i → %s", (stock, requested, expected) => {
      expect(level(stock).covers(qty(requested))).toBe(expected);
    });

    it("aceita outro StockLevel", () => {
      expect(level(5).covers(level(5))).toBe(true);
      expect(level(5).covers(level(6))).toBe(false);
      expect(level(5).covers(StockLevel.zero())).toBe(true);
    });
  });

  describe("plus", () => {
    it("soma uma Quantity", () => {
      expect(level(10).plus(qty(5)).value).toBe(15);
    });

    it("soma outro StockLevel", () => {
      expect(level(10).plus(level(0)).value).toBe(10);
    });

    it("não altera a instância original", () => {
      const original = level(10);
      original.plus(qty(5));
      expect(original.value).toBe(10);
    });

    it("lança RangeError se ultrapassar o inteiro seguro", () => {
      expect(() => level(Number.MAX_SAFE_INTEGER).plus(qty(1))).toThrow(
        RangeError,
      );
    });
  });

  describe("minus", () => {
    it("subtrai uma Quantity", () => {
      expect(level(10).minus(qty(3)).value).toBe(7);
    });

    it("pode chegar a zero", () => {
      expect(level(10).minus(qty(10)).value).toBe(0);
    });

    it("subtrai outro StockLevel", () => {
      expect(level(10).minus(level(4)).value).toBe(6);
    });

    it("lança RangeError se ficar negativo (quem chama deve usar covers antes)", () => {
      expect(() => level(2).minus(qty(3))).toThrow(RangeError);
    });
  });

  describe("equals", () => {
    it("é igual quando os valores são iguais", () => {
      expect(level(3).equals(level(3))).toBe(true);
    });

    it("é diferente quando os valores diferem", () => {
      expect(level(3).equals(level(4))).toBe(false);
    });
  });
});
