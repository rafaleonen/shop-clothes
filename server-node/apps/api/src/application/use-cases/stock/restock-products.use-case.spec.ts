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
import type { RestockProductInput } from "./restock-product.use-case";
import { RestockProducts } from "./restock-products.use-case";

const NOW = new Date("2026-01-01T10:00:00Z");

/** O segundo update do lote falha pela version (o que o lock impede): o primeiro é desfeito. */
class ConflictOnSecondUpdateRepository extends InMemoryStockRepository {
  private updates = 0;

  override update(stockItem: StockItem): Promise<Either<StockUpdateError, void>> {
    this.updates += 1;
    if (this.updates < 2) return super.update(stockItem);
    stockItem.pullMovements();
    return Promise.resolve(
      left(new StockVersionConflictError(stockItem.productId, stockItem.version)),
    );
  }
}

describe("RestockProducts", () => {
  let stock: InMemoryStockRepository;
  let uow: InMemoryUnitOfWork;

  const restock = (items: RestockProductInput[], repository = stock) => {
    uow = new InMemoryUnitOfWork({ stock: repository });
    return new RestockProducts(uow, new FixedClock(NOW)).execute({ items });
  };

  const onHand = async (productId: string, repository = stock) =>
    (await repository.findByProduct(productId))?.onHand.value;

  beforeEach(() => {
    stock = new InMemoryStockRepository([
      makeStockItem({ onHand: stockLevel(10), reserved: stockLevel(3) }, "product-b"),
      makeStockItem({ onHand: stockLevel(0) }, "product-a"),
    ]);
  });

  it("soma ao físico de cada produto, grava um ADJUST por produto e devolve na ordem pedida", async () => {
    const items = expectRight(
      await restock([
        { productId: "product-b", quantity: 5 },
        { productId: "product-a", quantity: 2 },
      ]),
    );

    expect(items.map((i) => [i.productId, i.onHand.value, i.reserved.value])).toEqual([
      ["product-b", 15, 3],
      ["product-a", 2, 0],
    ]);
    expect([await onHand("product-b"), await onHand("product-a")]).toEqual([15, 2]);
    expect(stock.movements).toEqual([
      { productId: "product-b", type: StockMovementEnum.Adjust, quantity: 5, orderId: null, occurredAt: NOW },
      { productId: "product-a", type: StockMovementEnum.Adjust, quantity: 2, orderId: null, occurredAt: NOW },
    ]);
  });

  it("trava todos os saldos de uma vez (em ordem de product_id) numa transação só", async () => {
    expectRight(
      await restock([
        { productId: "product-b", quantity: 1 },
        { productId: "product-a", quantity: 1 },
      ]),
    );

    expect(stock.locks).toEqual(["product-a", "product-b"]);
    expect(uow).toMatchObject({ commits: 1, rollbacks: 0 });
  });

  it.each([0, -1, 1.5])("uma quantidade %d → InvalidValueError, nada muda", async (quantity) => {
    const error = expectLeft(
      await restock([
        { productId: "product-a", quantity: 1 },
        { productId: "product-b", quantity },
      ]),
    );

    expect(error).toBeInstanceOf(InvalidValueError);
    expect(stock.movements).toEqual([]);
    expect(stock.locks).toEqual([]); // nem abriu a transação
  });

  it("lista vazia → InvalidValueError em items", async () => {
    expect(expectLeft(await restock([]))).toMatchObject({ field: "items", code: "invalid_value" });
  });

  it("produto repetido → InvalidValueError em items, nada muda", async () => {
    const error = expectLeft(
      await restock([
        { productId: "product-a", quantity: 1 },
        { productId: "product-a", quantity: 2 },
      ]),
    );

    expect(error).toMatchObject({ field: "items" });
    expect(stock.movements).toEqual([]);
  });

  it("um produto sem estoque → StockItemNotFoundError com o id, e nenhum saldo muda", async () => {
    const error = expectLeft(
      await restock([
        { productId: "product-a", quantity: 1 },
        { productId: "sem-estoque", quantity: 1 },
      ]),
    );

    expect(error).toBeInstanceOf(StockItemNotFoundError);
    expect(error.message).toContain("sem-estoque");
    expect(await onHand("product-a")).toBe(0);
    expect(stock.movements).toEqual([]);
    expect(uow).toMatchObject({ commits: 0, rollbacks: 1 });
  });

  it("conflito de version no meio do lote: devolve o erro e desfaz o que já tinha gravado", async () => {
    const conflicting = new ConflictOnSecondUpdateRepository(stock.items);

    const error = expectLeft(
      await restock(
        [
          { productId: "product-a", quantity: 1 },
          { productId: "product-b", quantity: 1 },
        ],
        conflicting,
      ),
    );

    expect(error).toBeInstanceOf(StockVersionConflictError);
    expect([await onHand("product-a", conflicting), await onHand("product-b", conflicting)]).toEqual([0, 10]);
    expect(conflicting.movements).toEqual([]);
    expect(uow).toMatchObject({ commits: 0, rollbacks: 1 });
  });
});
