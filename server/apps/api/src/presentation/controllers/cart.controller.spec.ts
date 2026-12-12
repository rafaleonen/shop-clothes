import { beforeEach, describe, expect, it } from "vitest";
import { AddCartItem } from "@/application/use-cases/cart/add-cart-item.use-case";
import { ChangeCartItemQuantity } from "@/application/use-cases/cart/change-cart-item-quantity.use-case";
import { ClearCart } from "@/application/use-cases/cart/clear-cart.use-case";
import { LoadCart } from "@/application/use-cases/cart/load-cart.use-case";
import { RemoveCartItem } from "@/application/use-cases/cart/remove-cart-item.use-case";
import { makeProduct } from "@test/factories/make-product";
import { ReplySpy } from "@test/fakes/reply-spy";
import { InMemoryCartRepository } from "@test/repositories/in-memory-cart.repository";
import { InMemoryProductRepository } from "@test/repositories/in-memory-product.repository";
import { CartController } from "./cart.controller";

describe("CartController", () => {
  let spy: ReplySpy;
  let carts: InMemoryCartRepository;
  let sut: CartController;

  beforeEach(() => {
    carts = new InMemoryCartRepository();
    const products = new InMemoryProductRepository([makeProduct({}, "p1")]);
    spy = new ReplySpy();
    sut = new CartController({
      load: new LoadCart(carts),
      add: new AddCartItem(carts, products),
      changeQuantity: new ChangeCartItemQuantity(carts),
      remove: new RemoveCartItem(carts),
      clear: new ClearCart(carts),
    });
  });

  it("load sem carrinho: vazio", async () => {
    expect(await sut.load("ana")).toEqual({ items: [], totalQuantity: 0 });
  });

  it("add devolve o carrinho inteiro", async () => {
    await sut.add("ana", { productId: "p1", quantity: 2 }, spy.reply);

    expect(await sut.add("ana", { productId: "p1", quantity: 1 }, spy.reply)).toEqual({
      items: [{ productId: "p1", quantity: 3 }],
      totalQuantity: 3,
    });
  });

  it("add de produto inexistente → 404", async () => {
    await sut.add("ana", { productId: "nope", quantity: 1 }, spy.reply);

    expect(spy.statusCode).toBe(404);
    expect(spy.body).toMatchObject({ code: "product_not_found" });
  });

  it("changeQuantity de produto fora do carrinho → 404 (cart_line_not_found)", async () => {
    await sut.changeQuantity("ana", { productId: "p1" }, { quantity: 2 }, spy.reply);

    expect(spy.statusCode).toBe(404);
    expect(spy.body).toMatchObject({ code: "cart_line_not_found" });
  });

  it("clear → 204, e o carrinho de cada usuário é separado", async () => {
    await sut.add("ana", { productId: "p1", quantity: 1 }, spy.reply);
    await sut.add("bruno", { productId: "p1", quantity: 4 }, spy.reply);

    const cleared = new ReplySpy();
    await sut.clear("ana", cleared.reply);

    expect(cleared.statusCode).toBe(204);
    expect(await sut.load("ana")).toEqual({ items: [], totalQuantity: 0 });
    expect(await sut.load("bruno")).toMatchObject({ totalQuantity: 4 });
  });
});
