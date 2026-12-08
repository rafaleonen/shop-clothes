import { describe, expect, it } from "vitest";
import { expectLeft, expectRight } from "@test/helpers/either";
import { Money } from "./money.vo";
import { Quantity } from "./quantity.vo";
import { InvalidValueError } from "../errors/shared.errors";

const money = (cents: number): Money => expectRight(Money.fromCents(cents));
const qty = (value: number): Quantity => expectRight(Quantity.of(value));

describe("Money", () => {
  describe("fromCents", () => {
    it.each([0, 1, 1990, Number.MAX_SAFE_INTEGER])(
      "cria a partir de %i centavos",
      (cents) => {
        expect(expectRight(Money.fromCents(cents)).cents).toBe(cents);
      },
    );

    it.each([
      ["negativo", -1],
      ["fracionário", 10.5],
      ["NaN", Number.NaN],
      ["Infinity", Number.POSITIVE_INFINITY],
      ["acima do inteiro seguro", Number.MAX_SAFE_INTEGER + 1],
    ])("rejeita valor %s", (_, cents) => {
      expect(expectLeft(Money.fromCents(cents))).toBeInstanceOf(
        InvalidValueError,
      );
    });

    it("expõe o campo inválido no erro", () => {
      expect(expectLeft(Money.fromCents(-1))).toMatchObject({
        field: "Money",
        code: "invalid_value",
      });
    });
  });

  describe("zero", () => {
    it("tem 0 centavos", () => {
      expect(Money.zero().cents).toBe(0);
    });
  });

  describe("add", () => {
    it("soma os centavos", () => {
      const total = money(1000).add(money(250));
      expect(total.cents).toBe(1250);
    });

    it("não sofre erro de ponto flutuante (0,10 + 0,20 = 0,30)", () => {
      const total = money(10).add(money(20));
      expect(total.cents).toBe(30);
    });

    it("não altera as instâncias originais", () => {
      const a = money(100);
      const b = money(50);
      a.add(b);
      expect(a.cents).toBe(100);
      expect(b.cents).toBe(50);
    });

    it("permite somar zero", () => {
      expect(money(100).add(Money.zero()).cents).toBe(100);
    });

    it("lança RangeError se a soma ultrapassar o inteiro seguro (bug, não regra)", () => {
      expect(() => money(Number.MAX_SAFE_INTEGER).add(money(1))).toThrow(
        RangeError,
      );
    });
  });

  describe("subtract", () => {
    it("subtrai os centavos", () => {
      const result = expectRight(money(1000).subtract(money(250)));
      expect(result.cents).toBe(750);
    });

    it("permite resultado zero", () => {
      const result = expectRight(money(500).subtract(money(500)));
      expect(result.cents).toBe(0);
    });

    it("retorna left se o resultado ficar negativo", () => {
      const error = expectLeft(money(100).subtract(money(101)));
      expect(error).toBeInstanceOf(InvalidValueError);
      expect(error).toMatchObject({ field: "Money" });
    });
  });

  describe("multiply", () => {
    it.each([
      [1990, 3, 5970],
      [1990, 1, 1990],
      [0, 5, 0],
    ])("%i × %i = %i", (cents, quantity, expected) => {
      expect(money(cents).multiply(qty(quantity)).cents).toBe(expected);
    });

    it("não estoura com o maior preço suportado × Quantity.MAX", () => {
      const maxPrice = Math.floor(Number.MAX_SAFE_INTEGER / Quantity.MAX);
      const total = money(maxPrice).multiply(qty(Quantity.MAX));
      expect(total.cents).toBe(maxPrice * Quantity.MAX);
    });

    it("lança RangeError se o resultado ultrapassar o inteiro seguro (bug, não regra)", () => {
      expect(() => money(Number.MAX_SAFE_INTEGER).multiply(qty(2))).toThrow(
        RangeError,
      );
    });
  });

  describe("isGreaterThan", () => {
    it.each([
      [200, 100, true],
      [100, 200, false],
      [100, 100, false],
    ])("%i > %i → %s", (a, b, expected) => {
      expect(money(a).isGreaterThan(money(b))).toBe(expected);
    });
  });

  describe("equals", () => {
    it("é igual quando os centavos são iguais", () => {
      expect(money(100).equals(money(100))).toBe(true);
    });

    it("é diferente quando os centavos diferem", () => {
      expect(money(100).equals(money(101))).toBe(false);
    });

    it("é diferente de undefined", () => {
      expect(money(100).equals(undefined)).toBe(false);
    });
  });

  describe("format", () => {
    // \s cobre o espaço não separável (U+00A0) que o Intl usa após "R$"
    it.each([
      [1050, /^R\$\s10,50$/],
      [0, /^R\$\s0,00$/],
      [123456789, /^R\$\s1\.234\.567,89$/],
    ])("formata %i centavos em BRL", (cents, pattern) => {
      expect(money(cents).format()).toMatch(pattern);
    });
  });
});
