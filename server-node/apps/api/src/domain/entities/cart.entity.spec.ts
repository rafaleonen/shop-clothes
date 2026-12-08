import { describe, expect, it } from "vitest";
import { expectLeft, expectRight } from "@test/helpers/either";
import { makeCart, makeCartLines } from "@test/factories/make-cart";
import { quantity } from "@test/helpers/value-objects";
import { Cart } from "./cart.entity";
import { Quantity } from "@/domain/value-objects/quantity.vo";
import { CartLineNotFoundError } from "@/domain/errors/cart.errors";

const entries = (cart: Cart) =>
  cart.lines.map((l) => [l.productId, l.quantity.value]);

describe("Cart", () => {
  describe("create", () => {
    it("cria um carrinho vazio cujo id é o userId", () => {
      const cart = Cart.create("user-1");

      expect(cart.id).toBe("user-1");
      expect(cart.userId).toBe("user-1");
      expect(cart.isEmpty).toBe(true);
      expect(cart.totalQuantity).toBe(0);
    });
  });

  describe("addItem", () => {
    it("adiciona um produto novo", () => {
      const cart = Cart.create("user-1");
      expectRight(cart.addItem("p1", quantity(2)));

      expect(entries(cart)).toEqual([["p1", 2]]);
      expect(cart.totalQuantity).toBe(2);
    });

    it("soma à quantidade de um produto que já está", () => {
      const cart = makeCart({ lines: makeCartLines([["p1", 2]]) });
      expectRight(cart.addItem("p1", quantity(3)));
      expect(entries(cart)).toEqual([["p1", 5]]);
    });

    it("retorna left e não altera o carrinho se passar de Quantity.MAX", () => {
      const cart = makeCart({ lines: makeCartLines([["p1", Quantity.MAX]]) });

      expect(expectLeft(cart.addItem("p1", quantity(1)))).toMatchObject({
        field: "Quantity",
      });
      expect(entries(cart)).toEqual([["p1", Quantity.MAX]]);
    });
  });

  describe("changeQuantity", () => {
    it("troca a quantidade de um produto existente", () => {
      const cart = makeCart({ lines: makeCartLines([["p1", 2]]) });
      expectRight(cart.changeQuantity("p1", quantity(9)));
      expect(entries(cart)).toEqual([["p1", 9]]);
    });

    it("retorna CartLineNotFoundError e não altera o carrinho", () => {
      const cart = makeCart({ lines: makeCartLines([["p1", 2]]) });

      expect(expectLeft(cart.changeQuantity("p9", quantity(1)))).toBeInstanceOf(
        CartLineNotFoundError,
      );
      expect(entries(cart)).toEqual([["p1", 2]]);
    });
  });

  describe("removeItem", () => {
    it("remove o produto", () => {
      const cart = makeCart({
        lines: makeCartLines([
          ["p1", 2],
          ["p2", 1],
        ]),
      });
      cart.removeItem("p1");
      expect(entries(cart)).toEqual([["p2", 1]]);
    });

    it("é idempotente", () => {
      const cart = makeCart({ lines: makeCartLines([["p1", 2]]) });
      cart.removeItem("p9");
      expect(entries(cart)).toEqual([["p1", 2]]);
    });
  });

  describe("clear", () => {
    it("esvazia o carrinho", () => {
      const cart = makeCart({
        lines: makeCartLines([
          ["p1", 2],
          ["p2", 1],
        ]),
      });
      cart.clear();
      expect(cart.isEmpty).toBe(true);
    });
  });
});
