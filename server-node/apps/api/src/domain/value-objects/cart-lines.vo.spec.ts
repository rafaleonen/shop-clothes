import { describe, expect, it } from "vitest";
import { expectLeft, expectRight } from "@test/helpers/either";
import { makeCartLines } from "@test/factories/make-cart";
import { quantity } from "@test/helpers/value-objects";
import { CartLines } from "./cart-lines.vo";
import { CartLine } from "./cart-line.vo";
import { Quantity } from "./quantity.vo";
import {
  CartLineNotFoundError,
  DuplicateCartLineError,
} from "../errors/cart.errors";

const entries = (lines: CartLines) =>
  lines.lines.map((l) => [l.productId, l.quantity.value]);

describe("CartLines", () => {
  describe("empty", () => {
    it("não tem linhas", () => {
      const lines = CartLines.empty();
      expect(lines.isEmpty).toBe(true);
      expect(lines.totalQuantity).toBe(0);
    });
  });

  describe("of", () => {
    it("aceita produtos diferentes", () => {
      const lines = expectRight(
        CartLines.of([
          CartLine.create("p1", quantity(1)),
          CartLine.create("p2", quantity(2)),
        ]),
      );
      expect(entries(lines)).toEqual([
        ["p1", 1],
        ["p2", 2],
      ]);
    });

    it("aceita lista vazia", () => {
      expect(expectRight(CartLines.of([])).isEmpty).toBe(true);
    });

    it("retorna DuplicateCartLineError com produto repetido", () => {
      const error = expectLeft(
        CartLines.of([
          CartLine.create("p1", quantity(1)),
          CartLine.create("p1", quantity(2)),
        ]),
      );
      expect(error).toBeInstanceOf(DuplicateCartLineError);
      expect(error).toMatchObject({ productId: "p1" });
    });
  });

  describe("totalQuantity", () => {
    it("soma as quantidades de todas as linhas", () => {
      expect(
        makeCartLines([
          ["p1", 2],
          ["p2", 3],
        ]).totalQuantity,
      ).toBe(5);
    });
  });

  describe("add", () => {
    it("adiciona um produto novo no fim", () => {
      const lines = expectRight(
        makeCartLines([["p1", 2]]).add("p2", quantity(1)),
      );
      expect(entries(lines)).toEqual([
        ["p1", 2],
        ["p2", 1],
      ]);
    });

    it("soma à quantidade de um produto que já está", () => {
      const lines = expectRight(
        makeCartLines([["p1", 2]]).add("p1", quantity(3)),
      );
      expect(entries(lines)).toEqual([["p1", 5]]);
    });

    it("retorna left se a soma passar de Quantity.MAX", () => {
      const error = expectLeft(
        makeCartLines([["p1", Quantity.MAX]]).add("p1", quantity(1)),
      );
      expect(error).toMatchObject({ field: "Quantity" });
    });

    it("não altera a instância original", () => {
      const original = makeCartLines([["p1", 2]]);
      original.add("p2", quantity(1));
      expect(entries(original)).toEqual([["p1", 2]]);
    });
  });

  describe("setQuantity", () => {
    it("troca a quantidade mantendo a posição", () => {
      const lines = expectRight(
        makeCartLines([
          ["p1", 2],
          ["p2", 1],
        ]).setQuantity("p1", quantity(7)),
      );
      expect(entries(lines)).toEqual([
        ["p1", 7],
        ["p2", 1],
      ]);
    });

    it("retorna CartLineNotFoundError se o produto não está", () => {
      const error = expectLeft(
        makeCartLines([["p1", 2]]).setQuantity("p9", quantity(1)),
      );
      expect(error).toBeInstanceOf(CartLineNotFoundError);
      expect(error).toMatchObject({ productId: "p9" });
    });
  });

  describe("remove", () => {
    it("remove o produto", () => {
      const lines = makeCartLines([
        ["p1", 2],
        ["p2", 1],
      ]).remove("p1");
      expect(entries(lines)).toEqual([["p2", 1]]);
    });

    it("é idempotente: remover produto ausente não muda nada", () => {
      const lines = makeCartLines([["p1", 2]]).remove("p9");
      expect(entries(lines)).toEqual([["p1", 2]]);
    });
  });
});
