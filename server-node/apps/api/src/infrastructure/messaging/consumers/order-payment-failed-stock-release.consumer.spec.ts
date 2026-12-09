import { beforeEach, describe, expect, it } from "vitest";
import { left } from "@/core/either";
import { ReleaseStockOnPaymentFailed } from "@/application/use-cases/stock/release-stock-on-payment-failed.use-case";
import { StockVersionConflictError } from "@/domain/errors/stock.errors";
import { StockAllocationService } from "@/domain/services/stock-allocation.service";
import { makeOrder } from "@test/factories/make-order";
import { makeStockItem } from "@test/factories/make-stock-item";
import { FixedClock } from "@test/fakes/fixed-clock";
import { InMemoryUnitOfWork } from "@test/fakes/in-memory-unit-of-work";
import { SpyLogger } from "@test/fakes/spy-logger";
import { stockLevel } from "@test/helpers/value-objects";
import { InMemoryOrderRepository } from "@test/repositories/in-memory-order.repository";
import { InMemoryStockRepository } from "@test/repositories/in-memory-stock.repository";
import { InvalidMessageError, type IncomingMessage } from "../incoming-message";
import { OrderPaymentFailedStockReleaseConsumer } from "./order-payment-failed-stock-release.consumer";

const message = (
  body: unknown,
  aggregateId = "order-1",
): IncomingMessage => ({
  messageId: "event-1",
  routingKey: "order.payment_failed",
  aggregateId,
  body,
  headers: {},
});

const validBody = {
  failedAt: "2026-12-08T15:00:00.000Z",
  reason: "Recusado (sem saldo)",
};

describe("OrderPaymentFailedStockReleaseConsumer", () => {
  let stock: InMemoryStockRepository;
  let sut: OrderPaymentFailedStockReleaseConsumer;

  const build = (stockRepository: InMemoryStockRepository) =>
    new OrderPaymentFailedStockReleaseConsumer(
      new ReleaseStockOnPaymentFailed(
        new InMemoryUnitOfWork({
          orders: new InMemoryOrderRepository([makeOrder()]),
          stock: stockRepository,
        }),
        new StockAllocationService(),
        new FixedClock(),
        new SpyLogger(),
      ),
    );

  beforeEach(() => {
    stock = new InMemoryStockRepository([
      makeStockItem({ reserved: stockLevel(2) }, "product-1"),
    ]);
    sut = build(stock);
  });

  it("libera o estoque do pedido do header aggregate-id", async () => {
    await sut.handle(message(validBody));

    expect(stock.items[0]?.reserved.value).toBe(0);
  });

  it("mensagem repetida termina sem erro (ack), sem liberar de novo", async () => {
    await sut.handle(message(validBody));

    await expect(sut.handle(message(validBody))).resolves.toBeUndefined();
    expect(stock.movements).toHaveLength(1);
  });

  it.each([
    ["sem reason", { failedAt: validBody.failedAt }],
    ["failedAt que não é data", { ...validBody, failedAt: "ontem" }],
    ["corpo que não é objeto", "order.payment_failed"],
  ])("rejeita mensagem inválida (%s) sem tocar no estoque", async (_, body) => {
    await expect(sut.handle(message(body))).rejects.toBeInstanceOf(
      InvalidMessageError,
    );
    expect(stock.movements).toEqual([]);
  });

  it("pedido inexistente vai para a DLQ (InvalidMessageError)", async () => {
    await expect(
      sut.handle(message(validBody, "missing")),
    ).rejects.toBeInstanceOf(InvalidMessageError);
  });

  it("reserva que não cobre o pedido vai para a DLQ (InvalidMessageError)", async () => {
    sut = build(
      new InMemoryStockRepository([
        makeStockItem({ reserved: stockLevel(1) }, "product-1"),
      ]),
    );

    await expect(sut.handle(message(validBody))).rejects.toBeInstanceOf(
      InvalidMessageError,
    );
  });

  it("conflito de version persistente lança erro comum (retry com atraso)", async () => {
    class AlwaysConflicting extends InMemoryStockRepository {
      override update(stockItem: Parameters<InMemoryStockRepository["update"]>[0]) {
        return Promise.resolve(
          left(new StockVersionConflictError(stockItem.productId, 0)),
        );
      }
    }
    sut = build(
      new AlwaysConflicting([
        makeStockItem({ reserved: stockLevel(2) }, "product-1"),
      ]),
    );

    const error: unknown = await sut.handle(message(validBody)).catch(
      (e: unknown) => e,
    );

    expect(error).toBeInstanceOf(Error);
    expect(error).not.toBeInstanceOf(InvalidMessageError);
  });
});
