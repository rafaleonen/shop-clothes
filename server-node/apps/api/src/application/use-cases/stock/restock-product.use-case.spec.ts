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
import { expectLeft, expectRight } from "@test/helpers/either";
import { stockLevel } from "@test/helpers/value-objects";
import { InMemoryStockRepository } from "@test/repositories/in-memory-stock.repository";
import { MAX_STOCK_UPDATE_ATTEMPTS } from "./update-stock-with-retry";
import { RestockProduct } from "./restock-product.use-case";

const NOW = new Date("2026-01-01T10:00:00Z");

/** Simula checkouts concorrentes: os primeiros `conflicts` updates falham. */
class ConflictingStockRepository extends InMemoryStockRepository {
  updates = 0;
  constructor(
    stockItems: StockItem[],
    private conflicts: number,
  ) {
    super(stockItems);
  }

  override update(stockItem: StockItem): Promise<Either<StockUpdateError, void>> {
    this.updates++;
    if (this.conflicts > 0) {
      this.conflicts--;
      stockItem.pullMovements();
      return Promise.resolve(
        left(new StockVersionConflictError(stockItem.productId, stockItem.version)),
      );
    }
    return super.update(stockItem);
  }
}

describe("RestockProduct", () => {
  let stock: InMemoryStockRepository;

  const restock = (quantity: number, repository = stock) =>
    new RestockProduct(repository, new FixedClock(NOW)).execute({ productId: "product-1", quantity });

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

  it("conflito de versão: recarrega e tenta de novo", async () => {
    const conflicting = new ConflictingStockRepository(stock.items, 1);

    expect(expectRight(await restock(5, conflicting)).onHand.value).toBe(15);
    expect(conflicting.updates).toBe(2);
    expect(conflicting.movements).toHaveLength(1);
  });

  it(`conflito em todas as ${MAX_STOCK_UPDATE_ATTEMPTS} tentativas → StockVersionConflictError`, async () => {
    const conflicting = new ConflictingStockRepository(stock.items, MAX_STOCK_UPDATE_ATTEMPTS);

    expect(expectLeft(await restock(5, conflicting))).toBeInstanceOf(StockVersionConflictError);
    expect((await conflicting.findByProduct("product-1"))?.onHand.value).toBe(10);
    expect(conflicting.updates).toBe(MAX_STOCK_UPDATE_ATTEMPTS);
  });
});
