import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { makeCategory } from "@test/factories/make-category";
import { makeProduct } from "@test/factories/make-product";
import { makeStockItem } from "@test/factories/make-stock-item";
import { expectRight } from "@test/helpers/either";
import { startTestDatabase, type TestDatabase } from "@test/helpers/postgres";
import { productName, sku, stockLevel } from "@test/helpers/value-objects";
import { DrizzleCategoryRepository } from "./drizzle-category.repository";
import { DrizzleProductRepository } from "./drizzle-product.repository";
import { DrizzleStockOverviewReader } from "./drizzle-stock-overview.reader";
import { DrizzleStockRepository } from "./drizzle-stock.repository";

const CATEGORY_ID = "00000000-0000-4000-8000-000000000002";
const SHIRT_ID = "00000000-0000-4000-8000-000000000011";
const PANTS_ID = "00000000-0000-4000-8000-000000000012";
const PERCENT_ID = "00000000-0000-4000-8000-000000000013";

describe("DrizzleStockOverviewReader", () => {
  let database: TestDatabase;
  let reader: DrizzleStockOverviewReader;

  beforeAll(async () => {
    database = await startTestDatabase();
    reader = new DrizzleStockOverviewReader(database.db);
  }, 120_000);

  afterAll(async () => {
    await database.stop();
  });

  beforeEach(async () => {
    await database.truncate();
    const { db } = database;
    expectRight(await new DrizzleCategoryRepository(db).create(makeCategory({}, CATEGORY_ID)));
    const products = new DrizzleProductRepository(db);
    const stock = new DrizzleStockRepository(db);
    for (const [id, name, code] of [
      [SHIRT_ID, "Camiseta Básica", "CAM-001"],
      [PANTS_ID, "Calça Jeans", "CAL-001"],
      [PERCENT_ID, "Promo 100% algodão", "PRO-001"],
    ] as const) {
      expectRight(
        await products.create(makeProduct({ categoryId: CATEGORY_ID, name: productName(name), sku: sku(code) }, id)),
      );
    }
    expectRight(await stock.create(makeStockItem({ onHand: stockLevel(10), reserved: stockLevel(3) }, SHIRT_ID)));
    expectRight(await stock.create(makeStockItem({}, PANTS_ID)));
    expectRight(await stock.create(makeStockItem({}, PERCENT_ID)));
  });

  const ids = async (search?: string) =>
    (await reader.find(search === undefined ? {} : { search }, { pageSize: 10 })).items.map((i) => i.productId);

  it("todos os saldos com o produto, pelo nome", async () => {
    const page = await reader.find({}, { pageSize: 10 });

    expect(page.items.map((item) => item.productId)).toEqual([PANTS_ID, SHIRT_ID, PERCENT_ID]);
    expect(page.items[1]).toEqual({
      productId: SHIRT_ID,
      onHand: 10,
      reserved: 3,
      available: 7,
      product: {
        id: SHIRT_ID,
        sku: "CAM-001",
        name: "Camiseta Básica",
        priceCents: 4990,
        imageUrl: null,
        active: true,
      },
    });
    expect(page.nextCursor).toBeNull();
  });

  it.each([
    ["nome, sem diferenciar maiúsculas", "camiseta", [SHIRT_ID]],
    ["SKU", "cal-0", [PANTS_ID]],
    ["nome ou SKU", "ca", [PANTS_ID, SHIRT_ID]],
    ["palavras em campos diferentes não se somam", "camiseta cal", []],
    ["radical: o plural encontra o singular", "camisetas", [SHIRT_ID]],
    ["stopword ignorada", "camiseta de", [SHIRT_ID]],
    ["prefixo em mais de uma palavra", "cami bás", [SHIRT_ID]],
    ["símbolos são separadores, não operadores", "100% | !algod", [PERCENT_ID]],
    ["SKU com outro separador", "CAM_001", [SHIRT_ID]],
    ["sem nada pesquisável: não filtra", "--", [PANTS_ID, SHIRT_ID, PERCENT_ID]],
  ])("search por %s", async (_, search, expected) => {
    expect(await ids(search)).toEqual(expected);
  });

  it("segue o cursor (nome, id) até a última página", async () => {
    const first = await reader.find({}, { pageSize: 2 });
    expect(first.items.map((item) => item.productId)).toEqual([PANTS_ID, SHIRT_ID]);
    expect(first.nextCursor).toEqual({ name: "Camiseta Básica", id: SHIRT_ID });

    const second = await reader.find({}, { pageSize: 2, after: first.nextCursor! });
    expect(second.items.map((item) => item.productId)).toEqual([PERCENT_ID]);
    expect(second.nextCursor).toBeNull();
  });
});
