import { beforeEach, describe, expect, it } from "vitest";
import { left, type Either } from "@/core/either";
import type { StockItem } from "@/domain/entities/stock-item.entity";
import { StockMovementEnum } from "@/domain/enums/stock.enums";
import { OrderNotFoundError } from "@/domain/errors/order.errors";
import {
  InvalidStockOperationError,
  StockVersionConflictError,
} from "@/domain/errors/stock.errors";
import type { StockUpdateError } from "@/domain/repositories/stock.repository";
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
import { InMemoryStockRepository } from "@test/repositories/in-memory-stock.repository";
import {
  MAX_RELEASE_ATTEMPTS,
  ReleaseStockOnPaymentFailed,
} from "./release-stock-on-payment-failed.use-case";

const NOW = new Date("2026-12-08T15:00:00Z");
const CONSUMER = "api.stock-release";
const input = { eventId: "event-1", consumer: CONSUMER, orderId: "order-1" };
const logCtx = { eventId: "event-1", orderId: "order-1" };

// makeOrder: um item, 2 × product-1.
const stockWith = (reserved: number) =>
  makeStockItem(
    { onHand: stockLevel(10), reserved: stockLevel(reserved) },
    "product-1",
  );

/** Simula outro processo alterando o saldo: os primeiros `conflicts` updates falham. */
class ConflictingStockRepository extends InMemoryStockRepository {
  constructor(
    stockItems: StockItem[],
    private conflicts: number,
  ) {
    super(stockItems);
  }

  override update(
    stockItem: StockItem,
  ): Promise<Either<StockUpdateError, void>> {
    if (this.conflicts > 0) {
      this.conflicts--;
      stockItem.pullMovements(); // como o real: os pendentes são consumidos
      return Promise.resolve(
        left(
          new StockVersionConflictError(stockItem.productId, stockItem.version),
        ),
      );
    }
    return super.update(stockItem);
  }
}

describe("ReleaseStockOnPaymentFailed", () => {
  let orders: InMemoryOrderRepository;
  let inbox: InMemoryInboxRepository;
  let logger: SpyLogger;

  const setup = (stock: InMemoryStockRepository) => {
    const uow = new InMemoryUnitOfWork({ orders, stock, inbox });
    const sut = new ReleaseStockOnPaymentFailed(
      uow,
      new StockAllocationService(),
      new FixedClock(NOW),
      logger,
    );
    return { sut, uow };
  };

  beforeEach(() => {
    orders = new InMemoryOrderRepository([makeOrder()]);
    inbox = new InMemoryInboxRepository();
    logger = new SpyLogger();
  });

  it("devolve a reserva ao disponível, grava o RELEASE e registra a mensagem na inbox", async () => {
    const stock = new InMemoryStockRepository([stockWith(2)]);
    const { sut, uow } = setup(stock);

    const result = await sut.execute(input);

    expect(expectRight(result)).toBe("released");
    const [saved] = stock.items;
    expect(saved?.reserved.value).toBe(0);
    expect(saved?.onHand.value).toBe(10);
    expect(saved?.version).toBe(1);
    expect(stock.movements).toEqual([
      {
        productId: "product-1",
        type: StockMovementEnum.Release,
        quantity: 2,
        orderId: "order-1",
        occurredAt: NOW,
      },
    ]);
    expect(inbox.items).toEqual([
      { messageId: "event-1", consumer: CONSUMER, processedAt: NOW },
    ]);
    expect(uow.commits).toBe(1);
    expect(logger.entries).toEqual([
      { level: "info", message: "stock.released", ctx: logCtx },
    ]);
  });

  it("mensagem reentregue (já na inbox) não muda nada", async () => {
    const stock = new InMemoryStockRepository([stockWith(2)]);
    const { sut } = setup(stock);
    await sut.execute(input);

    const result = await sut.execute(input);

    expect(expectRight(result)).toBe("already_released");
    expect(stock.items[0]?.reserved.value).toBe(0);
    expect(stock.items[0]?.version).toBe(1);
    expect(stock.movements).toHaveLength(1);
    expect(inbox.items).toHaveLength(1);
    expect(logger.entries.at(-1)).toEqual({
      level: "debug",
      message: "stock.release_duplicate_ignored",
      ctx: logCtx,
    });
  });

  it("a mesma mensagem em outro consumer é processada (a inbox é por consumer)", async () => {
    inbox = new InMemoryInboxRepository([
      { messageId: "event-1", consumer: "outro-consumer", processedAt: NOW },
    ]);
    const stock = new InMemoryStockRepository([stockWith(2)]);
    const { sut } = setup(stock);

    const result = await sut.execute(input);

    expect(expectRight(result)).toBe("released");
    expect(inbox.items).toHaveLength(2);
  });

  it("outro evento para o mesmo pedido é barrado pela unique dos movimentos, com rollback", async () => {
    // Outros pedidos mantêm reserva: a segunda liberação passa pelo domínio e só o "banco" barra.
    const stock = new InMemoryStockRepository([stockWith(5)]);
    const { sut, uow } = setup(stock);
    await sut.execute(input);

    const result = await sut.execute({ ...input, eventId: "event-2" });

    expect(expectRight(result)).toBe("already_released");
    expect(stock.items[0]?.reserved.value).toBe(3);
    expect(stock.movements).toHaveLength(1);
    expect(uow.rollbacks).toBe(1);
    // O rollback desfez o registro do event-2: só o primeiro ficou.
    expect(inbox.items.map((m) => m.messageId)).toEqual(["event-1"]);
    expect(logger.entries.at(-1)).toMatchObject({
      level: "warn",
      message: "stock.release_already_recorded",
    });
  });

  it("conflito de version: tenta de novo numa transação nova (o rollback desfaz a inbox)", async () => {
    const stock = new ConflictingStockRepository([stockWith(2)], 1);
    const { sut, uow } = setup(stock);

    const result = await sut.execute(input);

    expect(expectRight(result)).toBe("released");
    expect(stock.items[0]?.reserved.value).toBe(0);
    expect(uow.rollbacks).toBe(1);
    expect(uow.commits).toBe(1);
    expect(inbox.items).toHaveLength(1);
  });

  it(`conflito em todas as ${MAX_RELEASE_ATTEMPTS} tentativas: devolve o conflito, sem registrar na inbox`, async () => {
    const stock = new ConflictingStockRepository(
      [stockWith(2)],
      MAX_RELEASE_ATTEMPTS,
    );
    const { sut, uow } = setup(stock);

    const result = await sut.execute(input);

    expect(expectLeft(result)).toBeInstanceOf(StockVersionConflictError);
    expect(stock.items[0]?.reserved.value).toBe(2);
    expect(uow.rollbacks).toBe(MAX_RELEASE_ATTEMPTS);
    expect(inbox.items).toEqual([]); // a próxima entrega (retry) processa de novo
  });

  it("pedido inexistente → OrderNotFoundError, sem registrar na inbox", async () => {
    const stock = new InMemoryStockRepository([stockWith(2)]);
    const { sut } = setup(stock);

    const result = await sut.execute({ ...input, orderId: "missing" });

    expect(expectLeft(result)).toBeInstanceOf(OrderNotFoundError);
    expect(stock.movements).toEqual([]);
    expect(inbox.items).toEqual([]);
  });

  it("reserva menor que o pedido → InvalidStockOperationError, sem alterar nada", async () => {
    const stock = new InMemoryStockRepository([stockWith(1)]);
    const { sut, uow } = setup(stock);

    const result = await sut.execute(input);

    expect(expectLeft(result)).toBeInstanceOf(InvalidStockOperationError);
    expect(stock.items[0]?.reserved.value).toBe(1);
    expect(stock.movements).toEqual([]);
    expect(inbox.items).toEqual([]);
    expect(uow.rollbacks).toBe(1);
  });
});
