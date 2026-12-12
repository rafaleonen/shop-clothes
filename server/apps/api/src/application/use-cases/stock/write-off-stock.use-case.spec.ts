import { beforeEach, describe, expect, it } from "vitest";
import { StockMovementEnum } from "@/domain/enums/stock.enums";
import { InvalidValueError } from "@/domain/errors/shared.errors";
import {
  InsufficientStockError,
  StockItemNotFoundError,
} from "@/domain/errors/stock.errors";
import { makeStockItem } from "@test/factories/make-stock-item";
import { FixedClock } from "@test/fakes/fixed-clock";
import { InMemoryUnitOfWork } from "@test/fakes/in-memory-unit-of-work";
import { expectLeft, expectRight } from "@test/helpers/either";
import { stockLevel } from "@test/helpers/value-objects";
import { InMemoryStockRepository } from "@test/repositories/in-memory-stock.repository";
import { WriteOffStock } from "./write-off-stock.use-case";

const NOW = new Date("2026-01-01T10:00:00Z");

describe("WriteOffStock", () => {
  let stock: InMemoryStockRepository;

  const writeOff = (quantity: number) =>
    new WriteOffStock(new InMemoryUnitOfWork({ stock }), new FixedClock(NOW)).execute({ productId: "product-1", quantity });

  beforeEach(() => {
    // 10 no físico, 3 reservados: 7 disponíveis para baixa.
    stock = new InMemoryStockRepository([
      makeStockItem({ onHand: stockLevel(10), reserved: stockLevel(3) }, "product-1"),
    ]);
  });

  it("baixa todo o disponível (o limite) e grava um ADJUST negativo", async () => {
    const item = expectRight(await writeOff(7));

    expect([item.onHand.value, item.reserved.value, item.available.value]).toEqual([3, 3, 0]);
    expect(stock.movements).toMatchObject([{ type: StockMovementEnum.Adjust, quantity: -7, orderId: null }]);
  });

  it("não toca no reservado: uma unidade além do disponível → InsufficientStockError, nada muda", async () => {
    const error = expectLeft(await writeOff(8));

    expect(error).toBeInstanceOf(InsufficientStockError);
    expect(error).toMatchObject({ requested: 8, available: 7 });
    expect((await stock.findByProduct("product-1"))?.onHand.value).toBe(10);
    expect(stock.movements).toEqual([]);
  });

  it("quantidade inválida → InvalidValueError", async () => {
    expect(expectLeft(await writeOff(0))).toBeInstanceOf(InvalidValueError);
  });

  it("produto sem estoque → StockItemNotFoundError", async () => {
    stock = new InMemoryStockRepository();

    expect(expectLeft(await writeOff(1))).toBeInstanceOf(StockItemNotFoundError);
  });
});
