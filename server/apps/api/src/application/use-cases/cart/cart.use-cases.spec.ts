import { beforeEach, describe, expect, it } from "vitest";
import type { Cart } from "@/domain/entities/cart.entity";
import { CartLineNotFoundError } from "@/domain/errors/cart.errors";
import {
  ProductNotFoundError,
  ProductUnavailableError,
} from "@/domain/errors/product.errors";
import { InvalidValueError } from "@/domain/errors/shared.errors";
import { Quantity } from "@/domain/value-objects/quantity.vo";
import { makeCart, makeCartLines } from "@test/factories/make-cart";
import { makeProduct } from "@test/factories/make-product";
import { expectLeft, expectRight } from "@test/helpers/either";
import { sku } from "@test/helpers/value-objects";
import { InMemoryCartRepository } from "@test/repositories/in-memory-cart.repository";
import { InMemoryProductRepository } from "@test/repositories/in-memory-product.repository";
import { AddCartItem } from "./add-cart-item.use-case";
import { ChangeCartItemQuantity } from "./change-cart-item-quantity.use-case";
import { ClearCart } from "./clear-cart.use-case";
import { LoadCart } from "./load-cart.use-case";
import { RemoveCartItem } from "./remove-cart-item.use-case";

const USER = "user-1";

/** [productId, quantidade] de cada linha, para comparar carrinhos. */
const linesOf = (cart: Cart | null) => cart?.lines.map((l) => [l.productId, l.quantity.value]) ?? null;

describe("casos de uso do carrinho", () => {
  let carts: InMemoryCartRepository;
  let products: InMemoryProductRepository;

  beforeEach(() => {
    carts = new InMemoryCartRepository();
    products = new InMemoryProductRepository([
      makeProduct({}, "product-1"),
      makeProduct({ sku: sku("CAL-001") }, "product-2"),
      makeProduct({ sku: sku("ANT-001"), active: false }, "inativo"),
    ]);
  });

  const saved = () => carts.findByUserId(USER);

  describe("LoadCart", () => {
    it("sem carrinho: devolve um vazio, sem gravar", async () => {
      const cart = await new LoadCart(carts).execute({ userId: USER });

      expect(cart.isEmpty).toBe(true);
      expect(cart.userId).toBe(USER);
      expect(carts.items).toEqual([]);
    });

    it("com carrinho: as linhas gravadas", async () => {
      carts = new InMemoryCartRepository([makeCart({}, USER)]);

      expect(linesOf(await new LoadCart(carts).execute({ userId: USER }))).toEqual([["product-1", 2]]);
    });
  });

  describe("AddCartItem", () => {
    const add = (productId: string, quantity: number) =>
      new AddCartItem(carts, products).execute({ userId: USER, productId, quantity });

    it("primeiro item cria o carrinho", async () => {
      expect(linesOf(expectRight(await add("product-1", 2)))).toEqual([["product-1", 2]]);
      expect(linesOf(await saved())).toEqual([["product-1", 2]]);
    });

    it("produto que já está no carrinho soma a quantidade; outro vira nova linha", async () => {
      await add("product-1", 2);
      await add("product-2", 1);
      await add("product-1", 3);

      expect(linesOf(await saved())).toEqual([
        ["product-1", 5],
        ["product-2", 1],
      ]);
    });

    it("somar até Quantity.MAX é o limite; passar dele → InvalidValueError, nada muda", async () => {
      expectRight(await add("product-1", Quantity.MAX - 1));
      expectRight(await add("product-1", 1));

      expect(expectLeft(await add("product-1", 1))).toBeInstanceOf(InvalidValueError);
      expect(linesOf(await saved())).toEqual([["product-1", Quantity.MAX]]);
    });

    it.each([
      ["nope", 1, ProductNotFoundError],
      ["inativo", 1, ProductUnavailableError],
      ["product-1", 0, InvalidValueError],
    ])("%s × %i → %s, sem criar carrinho", async (productId, quantity, error) => {
      expect(expectLeft(await add(productId, quantity))).toBeInstanceOf(error);
      expect(await saved()).toBeNull();
    });
  });

  describe("ChangeCartItemQuantity", () => {
    const change = (productId: string, quantity: number) =>
      new ChangeCartItemQuantity(carts).execute({ userId: USER, productId, quantity });

    beforeEach(() => {
      carts = new InMemoryCartRepository([
        makeCart({ lines: makeCartLines([["product-1", 2], ["product-2", 1]]) }, USER),
      ]);
    });

    it("troca a quantidade (não soma)", async () => {
      expectRight(await change("product-1", 7));

      expect(linesOf(await saved())).toEqual([
        ["product-1", 7],
        ["product-2", 1],
      ]);
    });

    it("produto fora do carrinho → CartLineNotFoundError", async () => {
      expect(expectLeft(await change("product-9", 1))).toBeInstanceOf(CartLineNotFoundError);
    });

    it("sem carrinho → CartLineNotFoundError", async () => {
      carts = new InMemoryCartRepository();

      expect(expectLeft(await change("product-1", 1))).toBeInstanceOf(CartLineNotFoundError);
    });

    it("quantidade 0 → InvalidValueError (para tirar, use RemoveCartItem)", async () => {
      expect(expectLeft(await change("product-1", 0))).toBeInstanceOf(InvalidValueError);
      expect(linesOf(await saved())).toEqual([
        ["product-1", 2],
        ["product-2", 1],
      ]);
    });
  });

  describe("RemoveCartItem", () => {
    const remove = (productId: string) => new RemoveCartItem(carts).execute({ userId: USER, productId });

    it("tira a linha; tirar a última apaga o carrinho", async () => {
      carts = new InMemoryCartRepository([
        makeCart({ lines: makeCartLines([["product-1", 2], ["product-2", 1]]) }, USER),
      ]);

      expect(linesOf(await remove("product-1"))).toEqual([["product-2", 1]]);
      expect((await remove("product-2")).isEmpty).toBe(true);
      expect(await saved()).toBeNull();
    });

    it("idempotente: produto fora do carrinho, ou sem carrinho, não é erro", async () => {
      expect((await remove("product-1")).isEmpty).toBe(true);

      carts = new InMemoryCartRepository([makeCart({}, USER)]);
      expect(linesOf(await remove("product-9"))).toEqual([["product-1", 2]]);
    });
  });

  describe("ClearCart", () => {
    it("apaga o carrinho; sem carrinho também não é erro", async () => {
      carts = new InMemoryCartRepository([makeCart({}, USER)]);
      const sut = new ClearCart(carts);

      await sut.execute({ userId: USER });
      await sut.execute({ userId: USER });

      expect(await saved()).toBeNull();
    });
  });
});
