import { describe, expect, it } from "vitest";
import { OrderNotFoundError } from "@/domain/errors/order.errors";
import { makeOrder } from "@test/factories/make-order";
import { expectLeft, expectRight } from "@test/helpers/either";
import { InMemoryOrderRepository } from "@test/repositories/in-memory-order.repository";
import { LoadOrderById } from "./load-order-by-id.use-case";

describe("LoadOrderById", () => {
  const sut = new LoadOrderById(
    new InMemoryOrderRepository([makeOrder({ userId: "ana" }, "order-1")]),
  );

  it("sem dono esperado (painel): devolve o pedido", async () => {
    expect(expectRight(await sut.execute({ orderId: "order-1" })).id).toBe("order-1");
  });

  it("dono certo: devolve o pedido", async () => {
    const order = expectRight(await sut.execute({ orderId: "order-1", userId: "ana" }));

    expect(order.userId).toBe("ana");
  });

  it.each([
    ["pedido de outro usuário", { orderId: "order-1", userId: "bruno" }],
    ["pedido inexistente", { orderId: "nope" }],
  ])("%s → OrderNotFoundError", async (_, input) => {
    expect(expectLeft(await sut.execute(input))).toBeInstanceOf(OrderNotFoundError);
  });
});
