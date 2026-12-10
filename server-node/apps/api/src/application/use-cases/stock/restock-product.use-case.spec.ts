import { beforeEach, describe, expect, it } from "vitest";
import { left, type Either } from "@/core/either";
import type { StockItem } from "@/domain/entities/stock-item.entity";
import { StockMovementEnum } from "@/domain/enums/stock.enums";
import { InvalidValueError } from "@/domain/errors/shared.errors";
import {
  StockItemNotFoundError,
  StockVersionConflictError,
} from "@/domain/errors/stock.errors";
import type { StockUpdateError } from "@/domain/repositories/stock.repository";
import { makeStockItem } from "@test/factories/make-stock-item";
import { FixedClock } from "@test/fakes/fixed-clock";
import { InMemoryUnitOfWork } from "@test/fakes/in-memory-unit-of-work";
import { expectLeft, expectRight } from "@test/helpers/either";
import { stockLevel } from "@test/helpers/value-objects";
import { InMemoryStockRepository } from "@test/repositories/in-memory-stock.repository";
import { RestockProduct } from "./restock-product.use-case";

const NOW = new Date("2026-01-01T10:00:00Z");

/** Uma escrita sem lock alterou o saldo: o update falha pela version (o que o lock impede). */
class ConflictingStockRepository extends InMemoryStockRepository {
  override update(stockItem: StockItem): Promise<Either<StockUpdateError, void>> {
    stockItem.pullMovements();
    return Promise.resolve(
      left(new StockVersionConflictError(stockItem.productId, stockItem.version)),
    );
  }
}

describe("RestockProduct", () => {
  let stock: InMemoryStockRepository;

  let uow: InMemoryUnitOfWork;

  const restock = (quantity: number, repository = stock) => {
    uow = new InMemoryUnitOfWork({ stock: repository });
    return new RestockProduct(uow, new FixedClock(NOW)).execute({ productId: "product-1", quantity });
  };

  beforeEach(() => {
    stock = new InMemoryStockRepository([
      makeStockItem({ onHand: stockLevel(10), reserved: stockLevel(3) }, "product-1"),
    ]);
  });

  it("soma ao físico, mantém as reservas e grava um ADJUST positivo", async () => {
    const item = expectRight(await restock(5));

    expect([item.onHand.value, item.reserved.value, item.available.value]).toEqual([15, 3, 12]);
    expect((await stock.findByProduct("product-1"))?.onHand.value).toBe(15);
    expect(stock.movements).toEqual([
      { productId: "product-1", type: StockMovementEnum.Adjust, quantity: 5, orderId: null, occurredAt: NOW },
    ]);
  });

  it.each([0, -1, 1.5])("quantidade %d → InvalidValueError, nada muda", async (quantity) => {
    expect(expectLeft(await restock(quantity))).toBeInstanceOf(InvalidValueError);
    expect(stock.movements).toEqual([]);
  });

  it("produto sem estoque → StockItemNotFoundError", async () => {
    stock = new InMemoryStockRepository();

    expect(expectLeft(await restock(1))).toBeInstanceOf(StockItemNotFoundError);
  });

  it("trava o saldo (lock pessimista) e grava numa transação", async () => {
    expectRight(await restock(5));

    expect(stock.locks).toEqual(["product-1"]);
    expect(uow).toMatchObject({ commits: 1, rollbacks: 0 });
  });

  it("conflito de version (escrita sem lock): devolve o erro sem tentar de novo, com rollback", async () => {
    const conflicting = new ConflictingStockRepository(stock.items);

    expect(expectLeft(await restock(5, conflicting))).toBeInstanceOf(StockVersionConflictError);
    expect((await conflicting.findByProduct("product-1"))?.onHand.value).toBe(10);
    expect(conflicting.movements).toEqual([]);
    expect(uow).toMatchObject({ commits: 0, rollbacks: 1 });
  });
});
