import { describe, expect, it } from "vitest";
import { expectLeft, expectRight } from "@test/helpers/either";
import { makeCart, makeCartLines } from "@test/factories/make-cart";
import { makeProduct } from "@test/factories/make-product";
import { money, productName, sku } from "@test/helpers/value-objects";
import { Cart } from "@/domain/entities/cart.entity";
import { EmptyCartError } from "@/domain/errors/cart.errors";
import {
  ProductNotFoundError,
  ProductUnavailableError,
} from "@/domain/errors/product.errors";
import { OrderPricingService } from "./order-pricing.service";

const service = new OrderPricingService();

const sequentialIds = () => {
  let n = 0;
  return () => `item-${++n}`;
};

const camiseta = () =>
  makeProduct(
    {
      name: productName("Camiseta Básica"),
      sku: sku("CAM-001"),
      price: money(4990),
    },
    "p1",
  );
const meia = () =>
  makeProduct(
    { name: productName("Meia"), sku: sku("MEI-001"), price: money(1000) },
    "p2",
  );

// p1: 2 × R$ 49,90 + p2: 3 × R$ 10,00
const cart = () =>
  makeCart({
    lines: makeCartLines([
      ["p1", 2],
      ["p2", 3],
    ]),
  });

describe("OrderPricingService", () => {
  it("copia preço, nome e SKU de cada produto para os itens do pedido", () => {
    const lines = expectRight(
      service.price(cart(), [camiseta(), meia()], sequentialIds()),
    );

    expect(
      lines.items.map((i) => ({
        id: i.id,
        productId: i.productId,
        name: i.productName.value,
        sku: i.sku.value,
        unitPriceCents: i.unitPrice.cents,
        quantity: i.quantity.value,
      })),
    ).toEqual([
      {
        id: "item-1",
        productId: "p1",
        name: "Camiseta Básica",
        sku: "CAM-001",
        unitPriceCents: 4990,
        quantity: 2,
      },
      {
        id: "item-2",
        productId: "p2",
        name: "Meia",
        sku: "MEI-001",
        unitPriceCents: 1000,
        quantity: 3,
      },
    ]);
    expect(lines.total.cents).toBe(4990 * 2 + 1000 * 3);
  });

  it("o snapshot não muda quando o preço do produto muda depois", () => {
    const product = camiseta();
    const lines = expectRight(
      service.price(
        makeCart({ lines: makeCartLines([["p1", 1]]) }),
        [product],
        sequentialIds(),
      ),
    );

    product.changePrice(money(9990), new Date("2026-01-02T10:00:00Z"));
    expect(lines.items[0]?.unitPrice.cents).toBe(4990);
  });

  it("ignora produtos que não estão no carrinho", () => {
    const lines = expectRight(
      service.price(
        makeCart({ lines: makeCartLines([["p1", 1]]) }),
        [camiseta(), meia()],
        sequentialIds(),
      ),
    );
    expect(lines.items.map((i) => i.productId)).toEqual(["p1"]);
  });

  it("rejeita carrinho vazio", () => {
    const error = expectLeft(
      service.price(Cart.create("user-1"), [camiseta()], sequentialIds()),
    );
    expect(error).toBeInstanceOf(EmptyCartError);
  });

  it("rejeita produto que não existe mais", () => {
    const error = expectLeft(
      service.price(cart(), [camiseta()], sequentialIds()),
    );
    expect(error).toBeInstanceOf(ProductNotFoundError);
    expect(error).toMatchObject({ code: "product_not_found" });
  });

  it("rejeita produto inativo", () => {
    const inactive = meia();
    inactive.deactivate(new Date("2026-01-02T10:00:00Z"));

    const error = expectLeft(
      service.price(cart(), [camiseta(), inactive], sequentialIds()),
    );
    expect(error).toBeInstanceOf(ProductUnavailableError);
  });

  it("não gera ids de item quando falha", () => {
    let calls = 0;
    const newId = () => `item-${++calls}`;

    expectLeft(service.price(cart(), [camiseta()], newId));
    expect(calls).toBe(0);
  });
});
