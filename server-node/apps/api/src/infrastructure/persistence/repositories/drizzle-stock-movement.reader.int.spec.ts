import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { StockMovementEnum } from "@/domain/enums/stock.enums";
import { makeCategory } from "@test/factories/make-category";
import { makeOrder } from "@test/factories/make-order";
import { makeOrderItem } from "@test/factories/make-order-item";
import { makeOrderLines } from "@test/factories/make-order-lines";
import { makeProduct } from "@test/factories/make-product";
import { makeStockItem } from "@test/factories/make-stock-item";
import { makeUser } from "@test/factories/make-user";
import { expectRight } from "@test/helpers/either";
import { startTestDatabase, type TestDatabase } from "@test/helpers/postgres";
import { quantity, sku } from "@test/helpers/value-objects";
import { DrizzleCategoryRepository } from "./drizzle-category.repository";
import { DrizzleOrderRepository } from "./drizzle-order.repository";
import { DrizzleProductRepository } from "./drizzle-product.repository";
import { DrizzleStockMovementReader } from "./drizzle-stock-movement.reader";
import { DrizzleStockRepository } from "./drizzle-stock.repository";
import { DrizzleUserRepository } from "./drizzle-user.repository";

const USER_ID = "00000000-0000-4000-8000-000000000001";
const CATEGORY_ID = "00000000-0000-4000-8000-000000000002";
const SHIRT_ID = "00000000-0000-4000-8000-000000000011";
const PANTS_ID = "00000000-0000-4000-8000-000000000012";
const ORDER_ID = "00000000-0000-4000-8000-000000000021";

const T1 = new Date("2026-01-01T10:00:00.123Z");
const T2 = new Date("2026-01-01T11:00:00Z");

describe("DrizzleStockMovementReader", () => {
  let database: TestDatabase;
  let reader: DrizzleStockMovementReader;
  let stock: DrizzleStockRepository;

  const change = async (productId: string, apply: (item: NonNullable<Awaited<ReturnType<DrizzleStockRepository["findByProduct"]>>>) => void) => {
    const item = await stock.findByProduct(productId);
    if (!item) throw new Error(`sem estoque para ${productId}`);
    apply(item);
    expectRight(await stock.update(item));
  };

  beforeAll(async () => {
    database = await startTestDatabase();
    reader = new DrizzleStockMovementReader(database.db);
    stock = new DrizzleStockRepository(database.db);
  }, 120_000);

  afterAll(async () => {
    await database.stop();
  });

  beforeEach(async () => {
    await database.truncate();
    const { db } = database;
    expectRight(await new DrizzleUserRepository(db).create(makeUser({}, USER_ID)));
    expectRight(await new DrizzleCategoryRepository(db).create(makeCategory({}, CATEGORY_ID)));
    const products = new DrizzleProductRepository(db);
    expectRight(await products.create(makeProduct({ categoryId: CATEGORY_ID, sku: sku("CAM-001") }, SHIRT_ID)));
    expectRight(await products.create(makeProduct({ categoryId: CATEGORY_ID, sku: sku("CAL-001") }, PANTS_ID)));
    await new DrizzleOrderRepository(db).create(
      makeOrder(
        {
          userId: USER_ID,
          lines: makeOrderLines([makeOrderItem({ productId: SHIRT_ID }, "00000000-0000-4000-8000-000000000031")]),
        },
        ORDER_ID,
      ),
    );
    expectRight(await stock.create(makeStockItem({}, SHIRT_ID)));
    expectRight(await stock.create(makeStockItem({}, PANTS_ID)));

    // Camiseta: id 1 (T1), id 2 (T2, reserva), id 4 (T1, mesmo instante do 1). Calça: id 3.
    await change(SHIRT_ID, (item) => item.restock(quantity(5), T1));
    await change(SHIRT_ID, (item) => expectRight(item.reserve(ORDER_ID, quantity(2), T2)));
    await change(PANTS_ID, (item) => item.restock(quantity(1), T1));
    await change(SHIRT_ID, (item) => expectRight(item.writeOff(quantity(1), T1)));
  });

  it("só os do produto, do mais recente para o mais antigo; o id desempata o mesmo instante", async () => {
    const page = await reader.findByProduct(SHIRT_ID, { pageSize: 10 });

    expect(page.items).toEqual([
      { id: 2, productId: SHIRT_ID, type: StockMovementEnum.Reserve, quantity: 2, orderId: ORDER_ID, occurredAt: T2 },
      { id: 4, productId: SHIRT_ID, type: StockMovementEnum.Adjust, quantity: -1, orderId: null, occurredAt: T1 },
      { id: 1, productId: SHIRT_ID, type: StockMovementEnum.Adjust, quantity: 5, orderId: null, occurredAt: T1 },
    ]);
    expect(page.nextCursor).toBeNull();
  });

  it("segue o cursor (occurredAt, id) até a última página, sem repetir nem pular", async () => {
    const first = await reader.findByProduct(SHIRT_ID, { pageSize: 2 });
    expect(first.items.map((m) => m.id)).toEqual([2, 4]);
    expect(first.nextCursor).toEqual({ occurredAt: T1, id: 4 });

    const second = await reader.findByProduct(SHIRT_ID, { pageSize: 2, after: first.nextCursor! });
    expect(second.items.map((m) => m.id)).toEqual([1]);
    expect(second.nextCursor).toBeNull();
  });

  it("produto sem movimentos → página vazia", async () => {
    expect(await reader.findByProduct("00000000-0000-4000-8000-0000000000ff", { pageSize: 10 })).toEqual({
      items: [],
      nextCursor: null,
    });
  });
});
