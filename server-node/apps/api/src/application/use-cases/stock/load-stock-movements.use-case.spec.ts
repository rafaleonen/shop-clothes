import { beforeEach, describe, expect, it } from "vitest";
import type { StockItem } from "@/domain/entities/stock-item.entity";
import { StockMovementEnum } from "@/domain/enums/stock.enums";
import { StockItemNotFoundError } from "@/domain/errors/stock.errors";
import { makeStockItem } from "@test/factories/make-stock-item";
import { expectLeft, expectRight } from "@test/helpers/either";
import { quantity } from "@test/helpers/value-objects";
import { InMemoryStockMovementReader } from "@test/repositories/in-memory-stock-movement.reader";
import { InMemoryStockRepository } from "@test/repositories/in-memory-stock.repository";
import { LoadStockMovements } from "./load-stock-movements.use-case";

const T1 = new Date("2026-01-01T10:00:00Z");
const T2 = new Date("2026-01-01T11:00:00Z");

describe("LoadStockMovements", () => {
  let stock: InMemoryStockRepository;
  let sut: LoadStockMovements;

  /** Grava um movimento pelo caminho de verdade (o agregado + update). */
  const record = async (productId: string, change: (item: StockItem) => void) => {
    const item = await stock.findByProduct(productId);
    if (!item) throw new Error(`sem estoque para ${productId}`);
    change(item);
    expectRight(await stock.update(item));
  };

  beforeEach(async () => {
    stock = new InMemoryStockRepository([makeStockItem({}, "p1"), makeStockItem({}, "p2")]);
    sut = new LoadStockMovements(stock, new InMemoryStockMovementReader(stock));
    // p1: id 1 (T1), id 2 (T2), id 4 (T1, mesmo instante do id 1); p2: id 3.
    await record("p1", (item) => item.restock(quantity(5), T1));
    await record("p1", (item) => expectRight(item.reserve("order-1", quantity(2), T2)));
    await record("p2", (item) => item.restock(quantity(1), T1));
    await record("p1", (item) => expectRight(item.writeOff(quantity(1), T1)));
  });

  it("só os do produto, do mais recente para o mais antigo; o id desempata o mesmo instante", async () => {
    const page = expectRight(await sut.execute({ productId: "p1" }));

    expect(page.items.map((m) => [m.id, m.type, m.quantity])).toEqual([
      [2, StockMovementEnum.Reserve, 2],
      [4, StockMovementEnum.Adjust, -1],
      [1, StockMovementEnum.Adjust, 5],
    ]);
    expect(page.items[0]).toMatchObject({ orderId: "order-1", occurredAt: T2 });
    expect(page.nextCursor).toBeNull();
  });

  it("segue o cursor (occurredAt, id) até a última página", async () => {
    const first = expectRight(await sut.execute({ productId: "p1", pageSize: 2 }));
    expect(first.items.map((m) => m.id)).toEqual([2, 4]);
    expect(first.nextCursor).toEqual({ occurredAt: T1, id: 4 });

    const second = expectRight(
      await sut.execute({ productId: "p1", pageSize: 2, cursor: first.nextCursor! }),
    );
    expect(second.items.map((m) => m.id)).toEqual([1]);
    expect(second.nextCursor).toBeNull();
  });

  it("saldo sem movimentos → página vazia", async () => {
    stock = new InMemoryStockRepository([makeStockItem({}, "p3")]);
    sut = new LoadStockMovements(stock, new InMemoryStockMovementReader(stock));

    expect(expectRight(await sut.execute({ productId: "p3" }))).toEqual({ items: [], nextCursor: null });
  });

  it("produto sem estoque → StockItemNotFoundError", async () => {
    expect(expectLeft(await sut.execute({ productId: "nope" }))).toBeInstanceOf(StockItemNotFoundError);
  });
});
