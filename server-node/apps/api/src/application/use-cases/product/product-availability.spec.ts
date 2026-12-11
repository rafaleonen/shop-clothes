import { describe, expect, it } from "vitest";
import { makeProduct } from "@test/factories/make-product";
import { makeStockItem } from "@test/factories/make-stock-item";
import { sku, stockLevel } from "@test/helpers/value-objects";
import { InMemoryStockRepository } from "@test/repositories/in-memory-stock.repository";
import { withAvailabilityOf } from "./product-availability";

describe("withAvailabilityOf", () => {
  const stock = new InMemoryStockRepository([
    makeStockItem({ onHand: stockLevel(1) }, "com-saldo"), // a última unidade
    makeStockItem({ onHand: stockLevel(3), reserved: stockLevel(3) }, "tudo-reservado"),
    makeStockItem({}, "inativo"),
  ]);
  const product = (id: string, active = true) => makeProduct({ sku: sku(`SKU-${id}`), active }, id);

  it.each([
    ["disponível > 0 (o limite: 1)", "com-saldo", true, true],
    ["físico todo reservado", "tudo-reservado", true, false],
    ["sem linha em stock", "sem-estoque", true, false],
    ["inativo, mesmo com saldo", "inativo", false, false],
  ])("%s → inStock %s", async (_, id, active, inStock) => {
    const result = await withAvailabilityOf(stock, product(id, active));

    expect(result).toMatchObject({ product: { id }, inStock });
  });
});
