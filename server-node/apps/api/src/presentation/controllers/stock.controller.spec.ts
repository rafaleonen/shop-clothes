import { beforeEach, describe, expect, it } from "vitest";
import { LoadStock } from "@/application/use-cases/stock/load-stock.use-case";
import { LoadStockByProduct } from "@/application/use-cases/stock/load-stock-by-product.use-case";
import { LoadStockByProducts } from "@/application/use-cases/stock/load-stock-by-products.use-case";
import { RestockProduct } from "@/application/use-cases/stock/restock-product.use-case";
import { RestockProducts } from "@/application/use-cases/stock/restock-products.use-case";
import { WriteOffStock } from "@/application/use-cases/stock/write-off-stock.use-case";
import { makeStockItem } from "@test/factories/make-stock-item";
import { LoadStockMovements } from "@/application/use-cases/stock/load-stock-movements.use-case";
import { InMemoryStockMovementReader } from "@test/repositories/in-memory-stock-movement.reader";
import { FixedClock } from "@test/fakes/fixed-clock";
import { InMemoryUnitOfWork } from "@test/fakes/in-memory-unit-of-work";
import { ReplySpy } from "@test/fakes/reply-spy";
import { stockLevel } from "@test/helpers/value-objects";
import { makeProduct } from "@test/factories/make-product";
import { InMemoryProductRepository } from "@test/repositories/in-memory-product.repository";
import { InMemoryStockOverviewReader } from "@test/repositories/in-memory-stock-overview.reader";
import { InMemoryStockRepository } from "@test/repositories/in-memory-stock.repository";
import { StockController } from "./stock.controller";

describe("StockController", () => {
  let spy: ReplySpy;
  let sut: StockController;

  beforeEach(() => {
    const stock = new InMemoryStockRepository([
      makeStockItem({ onHand: stockLevel(10), reserved: stockLevel(3) }, "p1"),
    ]);
    const uow = new InMemoryUnitOfWork({ stock });
    const clock = new FixedClock();
    spy = new ReplySpy();
    const products = new InMemoryProductRepository([makeProduct({}, "p1")]);
    sut = new StockController({
      load: new LoadStock(new InMemoryStockOverviewReader(stock, products)),
      findByProduct: new LoadStockByProduct(stock),
      findByProducts: new LoadStockByProducts(stock),
      movements: new LoadStockMovements(stock, new InMemoryStockMovementReader(stock)),
      restock: new RestockProduct(uow, clock),
      restockBatch: new RestockProducts(uow, clock),
      writeOff: new WriteOffStock(uow, clock),
    });
  });

  it("overview: página com o saldo e o produto; search filtra", async () => {
    const page = await sut.overview({ pageSize: 1 });

    expect(page.items).toEqual([
      {
        productId: "p1",
        onHand: 10,
        reserved: 3,
        available: 7,
        product: {
          id: "p1",
          sku: "CAM-001",
          name: "Camiseta Básica",
          priceCents: 4990,
          imageUrl: null,
          active: true,
        },
      },
    ]);
    expect(page.pageSize).toBe(1);
    expect(page.nextCursor).toBeNull();

    expect((await sut.overview({ pageSize: 10, search: "nada" })).items).toEqual([]);
  });

  it("findByProduct: físico, reservado e disponível, sem version", async () => {
    expect(await sut.findByProduct({ productId: "p1" }, spy.reply)).toEqual({
      productId: "p1",
      onHand: 10,
      reserved: 3,
      available: 7,
    });
  });

  it("findByProduct sem estoque → 404 (stock_not_found)", async () => {
    await sut.findByProduct({ productId: "nope" }, spy.reply);

    expect(spy.statusCode).toBe(404);
    expect(spy.body).toMatchObject({ code: "stock_not_found" });
  });

  it("restock devolve o saldo novo", async () => {
    expect(await sut.restock({ productId: "p1" }, { quantity: 5 }, spy.reply)).toMatchObject({
      onHand: 15,
      available: 12,
    });
  });

  it("restockBatch devolve os saldos novos na ordem pedida", async () => {
    expect(await sut.restockBatch({ items: [{ productId: "p1", quantity: 5 }] }, spy.reply)).toEqual([
      { productId: "p1", onHand: 15, reserved: 3, available: 12 },
    ]);
  });

  it("restockBatch com um produto sem estoque → 404, nada muda", async () => {
    await sut.restockBatch(
      { items: [{ productId: "p1", quantity: 5 }, { productId: "nope", quantity: 1 }] },
      spy.reply,
    );

    expect(spy.statusCode).toBe(404);
    expect(spy.body).toMatchObject({ code: "stock_not_found" });
    expect(await sut.findByProduct({ productId: "p1" }, new ReplySpy().reply)).toMatchObject({ onHand: 10 });
  });

  it("writeOff além do disponível → 409; quantidade inválida → 422", async () => {
    await sut.writeOff({ productId: "p1" }, { quantity: 8 }, spy.reply);
    expect(spy.statusCode).toBe(409);
    expect(spy.body).toMatchObject({ code: "insufficient_stock" });

    const other = new ReplySpy();
    await sut.writeOff({ productId: "p1" }, { quantity: 0 }, other.reply);
    expect(other.statusCode).toBe(422);
    expect(other.body).toMatchObject({ field: "Quantity" });
  });

  it("list: na ordem pedida", async () => {
    expect((await sut.list({ productIds: ["nope", "p1"] })).map((s) => s.productId)).toEqual(["p1"]);
  });

  it("movements: a página do extrato, apresentada (datas ISO, cursor opaco)", async () => {
    await sut.restock({ productId: "p1" }, { quantity: 5 }, spy.reply);
    await sut.writeOff({ productId: "p1" }, { quantity: 2 }, spy.reply);

    const page = await sut.movements({ productId: "p1" }, { pageSize: 1 }, spy.reply);

    expect(page).toMatchObject({
      pageSize: 1,
      items: [{ id: 2, type: "ADJUST", quantity: -2, orderId: null, occurredAt: "2026-01-01T10:00:00.000Z" }],
    });
    expect(page).toHaveProperty("nextCursor");
    expect(page).not.toHaveProperty("nextCursor", null); // há o movimento 1 na próxima página
  });

  it("movements sem estoque → 404 (stock_not_found)", async () => {
    await sut.movements({ productId: "nope" }, { pageSize: 10 }, spy.reply);

    expect(spy.statusCode).toBe(404);
    expect(spy.body).toMatchObject({ code: "stock_not_found" });
  });
});
