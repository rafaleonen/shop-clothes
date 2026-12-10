import { beforeEach, describe, expect, it } from "vitest";
import { OrderStatusEnum } from "@/domain/enums/order.enums";
import { OrderNotFoundError } from "@/domain/errors/order.errors";
import { makeOrder } from "@test/factories/make-order";
import { expectLeft, expectRight } from "@test/helpers/either";
import { InMemoryOrderStatusHistoryReader } from "@test/repositories/in-memory-order-status-history.reader";
import { InMemoryOrderRepository } from "@test/repositories/in-memory-order.repository";
import { LoadOrderStatusHistory } from "./load-order-status-history.use-case";

const T1 = new Date("2026-01-01T10:05:00Z");

describe("LoadOrderStatusHistory", () => {
  let orders: InMemoryOrderRepository;
  let sut: LoadOrderStatusHistory;

  beforeEach(async () => {
    orders = new InMemoryOrderRepository([makeOrder({ userId: "ana" }, "order-ana")]);
    sut = new LoadOrderStatusHistory(orders, new InMemoryOrderStatusHistoryReader(orders));

    // Uma transição gravada pelo repositório, como faria o worker.
    const order = await orders.findById("order-ana");
    if (!order) throw new Error("seed");
    expectRight(order.markPaymentFailed("Recusado: sem saldo", T1));
    expectRight(await orders.update(order));
  });

  it("devolve as mudanças gravadas do pedido do usuário", async () => {
    const history = expectRight(await sut.execute({ orderId: "order-ana", userId: "ana" }));

    expect(history).toEqual([
      { id: 1, status: OrderStatusEnum.PaymentFailed, reason: "Recusado: sem saldo", occurredAt: T1 },
    ]);
  });

  it("sem userId (painel): qualquer pedido", async () => {
    expect(expectRight(await sut.execute({ orderId: "order-ana" }))).toHaveLength(1);
  });

  it("pedido de outro usuário → OrderNotFoundError", async () => {
    expect(expectLeft(await sut.execute({ orderId: "order-ana", userId: "bruno" }))).toBeInstanceOf(
      OrderNotFoundError,
    );
  });

  it("pedido inexistente → OrderNotFoundError", async () => {
    expect(expectLeft(await sut.execute({ orderId: "missing" }))).toBeInstanceOf(OrderNotFoundError);
  });
});
