import { beforeEach, describe, expect, it } from "vitest";
import { LoadStockByProduct } from "@/application/use-cases/stock/load-stock-by-product.use-case";
import { LoadStockByProducts } from "@/application/use-cases/stock/load-stock-by-products.use-case";
import { RestockProduct } from "@/application/use-cases/stock/restock-product.use-case";
import { WriteOffStock } from "@/application/use-cases/stock/write-off-stock.use-case";
import { makeStockItem } from "@test/factories/make-stock-item";
import { FixedClock } from "@test/fakes/fixed-clock";
import { ReplySpy } from "@test/fakes/reply-spy";
import { stockLevel } from "@test/helpers/value-objects";
import { InMemoryStockRepository } from "@test/repositories/in-memory-stock.repository";
import { StockController } from "./stock.controller";

describe("StockController", () => {
  let spy: ReplySpy;
  let sut: StockController;

  beforeEach(() => {
    const stock = new InMemoryStockRepository([
      makeStockItem({ onHand: stockLevel(10), reserved: stockLevel(3) }, "p1"),
    ]);
    const clock = new FixedClock();
    spy = new ReplySpy();
    sut = new StockController({
      findByProduct: new LoadStockByProduct(stock),
      findByProducts: new LoadStockByProducts(stock),
      restock: new RestockProduct(stock, clock),
      writeOff: new WriteOffStock(stock, clock),
    });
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
});
