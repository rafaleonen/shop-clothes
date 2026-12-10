import { beforeEach, describe, expect, it } from "vitest";
import { OrderStatusEnum } from "@/domain/enums/order.enums";
import { StockMovementEnum } from "@/domain/enums/stock.enums";
import { InvalidOrderTransitionError } from "@/domain/errors/order.errors";
import { InvalidValueError } from "@/domain/errors/shared.errors";
import { InvalidStockOperationError } from "@/domain/errors/stock.errors";
import { StockAllocationService } from "@/domain/services/stock-allocation.service";
import { makeOrder } from "@test/factories/make-order";
import { makeStockItem } from "@test/factories/make-stock-item";
import { FixedClock } from "@test/fakes/fixed-clock";
import { InMemoryUnitOfWork } from "@test/fakes/in-memory-unit-of-work";
import { SpyLogger } from "@test/fakes/spy-logger";
import { expectLeft, expectRight } from "@test/helpers/either";
import { stockLevel } from "@test/helpers/value-objects";
import { InMemoryInboxRepository } from "@test/repositories/in-memory-inbox.repository";
import { InMemoryOrderRepository } from "@test/repositories/in-memory-order.repository";
import { InMemoryOutboxRepository } from "@test/repositories/in-memory-outbox.repository";
import { InMemoryStockRepository } from "@test/repositories/in-memory-stock.repository";
import { MarkOrderPaid } from "./mark-order-paid.use-case";

const NOW = new Date("2026-12-10T15:00:00Z");
const AT = new Date("2026-12-10T14:58:00Z"); // hora do fato (≠ do relógio da api)
const input = { eventId: "event-1", consumer: "api.payment", orderId: "order-1", paymentReference: "pay-123", occurredAt: AT };

describe("MarkOrderPaid", () => {
  let orders: InMemoryOrderRepository;
  let stock: InMemoryStockRepository;
  let outbox: InMemoryOutboxRepository;
  let inbox: InMemoryInboxRepository;

  const markPaid = (override: Partial<typeof input> = {}) =>
    new MarkOrderPaid(
      {
        unitOfWork: new InMemoryUnitOfWork({ orders, stock, outbox, inbox }),
        clock: new FixedClock(NOW),
        logger: new SpyLogger(),
      },
      new StockAllocationService(),
    ).execute({ ...input, ...override });

  beforeEach(() => {
    // makeOrder: um item, 2 × product-1, pendente.
    orders = new InMemoryOrderRepository([makeOrder()]);
    stock = new InMemoryStockRepository([
      makeStockItem({ onHand: stockLevel(10), reserved: stockLevel(2) }, "product-1"),
    ]);
    outbox = new InMemoryOutboxRepository();
    inbox = new InMemoryInboxRepository();
  });

  it("PENDING → PAID: grava a referência, confirma o estoque (COMMIT) e publica order.paid", async () => {
    expect(expectRight(await markPaid())).toBe("applied");

    expect(await orders.findById("order-1")).toMatchObject({
      status: OrderStatusEnum.Paid,
      paymentReference: "pay-123",
      paidAt: AT,
    });
    // A reserva vira saída física: físico e reservado caem juntos, o disponível não muda.
    expect(stock.items[0]).toMatchObject({ onHand: { value: 8 }, reserved: { value: 0 } });
    expect(stock.movements).toEqual([
      { productId: "product-1", type: StockMovementEnum.Commit, quantity: 2, orderId: "order-1", occurredAt: AT },
    ]);
    expect(stock.locks).toEqual(["product-1"]);
    expect(outbox.items).toMatchObject([
      {
        type: "order.paid",
        aggregateId: "order-1",
        payload: { paymentReference: "pay-123", items: [{ productId: "product-1", quantity: 2 }] },
      },
    ]);
  });

  it("reserva menor que o pedido → InvalidStockOperationError, nada muda (nem o pedido)", async () => {
    stock = new InMemoryStockRepository([
      makeStockItem({ onHand: stockLevel(10), reserved: stockLevel(1) }, "product-1"),
    ]);

    expect(expectLeft(await markPaid())).toBeInstanceOf(InvalidStockOperationError);
    expect((await orders.findById("order-1"))?.status).toBe(OrderStatusEnum.Pending);
    expect(stock.movements).toEqual([]);
    expect(outbox.items).toEqual([]);
    expect(inbox.items).toEqual([]);
  });

  it("referência vazia → InvalidValueError, sem tocar no estoque", async () => {
    expect(expectLeft(await markPaid({ paymentReference: "  " }))).toBeInstanceOf(InvalidValueError);
    expect(stock.locks).toEqual([]);
  });

  it("pedido que já falhou no pagamento → InvalidOrderTransitionError", async () => {
    orders = new InMemoryOrderRepository([makeOrder({ status: OrderStatusEnum.PaymentFailed })]);

    expect(expectLeft(await markPaid())).toBeInstanceOf(InvalidOrderTransitionError);
    expect(stock.items[0]?.reserved.value).toBe(2);
  });

  it("já pago (outra mensagem) → already_applied, sem confirmar o estoque de novo", async () => {
    await markPaid();

    expect(expectRight(await markPaid({ eventId: "event-2" }))).toBe("already_applied");
    expect(stock.movements).toHaveLength(1);
    expect(outbox.items).toHaveLength(1);
  });
});
