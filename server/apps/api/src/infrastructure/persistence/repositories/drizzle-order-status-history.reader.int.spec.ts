import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { OrderStatusEnum } from "@/domain/enums/order.enums";
import { makeCategory } from "@test/factories/make-category";
import { makeOrder } from "@test/factories/make-order";
import { makeOrderItem } from "@test/factories/make-order-item";
import { makeOrderLines } from "@test/factories/make-order-lines";
import { makeProduct } from "@test/factories/make-product";
import { makeUser } from "@test/factories/make-user";
import { expectRight } from "@test/helpers/either";
import { startTestDatabase, type TestDatabase } from "@test/helpers/postgres";
import { orderStatusHistory } from "../drizzle/schema";
import { DrizzleCategoryRepository } from "./drizzle-category.repository";
import { DrizzleOrderRepository } from "./drizzle-order.repository";
import { DrizzleOrderStatusHistoryReader } from "./drizzle-order-status-history.reader";
import { DrizzleProductRepository } from "./drizzle-product.repository";
import { DrizzleUserRepository } from "./drizzle-user.repository";

const USER_ID = "00000000-0000-4000-8000-000000000001";
const CATEGORY_ID = "00000000-0000-4000-8000-000000000002";
const PRODUCT_ID = "00000000-0000-4000-8000-000000000011";
const ORDER_ID = "00000000-0000-4000-8000-000000000021";
const OTHER_ORDER_ID = "00000000-0000-4000-8000-000000000022";

const T0 = new Date("2026-01-01T10:00:00Z");
const T1 = new Date("2026-01-01T10:05:00.123Z");
const T2 = new Date("2026-01-01T11:00:00Z");

const orderRow = (id: string, itemId: string) =>
  makeOrder(
    {
      userId: USER_ID,
      lines: makeOrderLines([makeOrderItem({ productId: PRODUCT_ID }, itemId)]),
    },
    id,
  );

describe("DrizzleOrderStatusHistoryReader", () => {
  let database: TestDatabase;
  let reader: DrizzleOrderStatusHistoryReader;

  /** Grava linhas direto na tabela, na ordem dada (o id identity segue essa ordem). */
  const insert = (orderId: string, ...changes: { status: "PENDING" | "PAID" | "PAYMENT_FAILED"; occurredAt: Date; reason?: string }[]) =>
    database.db.insert(orderStatusHistory).values(
      changes.map((change) => ({
        orderId,
        status: change.status,
        reason: change.reason ?? null,
        occurredAt: change.occurredAt.toISOString(),
      })),
    );

  beforeAll(async () => {
    database = await startTestDatabase();
    reader = new DrizzleOrderStatusHistoryReader(database.db);
  }, 120_000);

  afterAll(async () => {
    await database.stop();
  });

  beforeEach(async () => {
    await database.truncate();
    const { db } = database;
    expectRight(await new DrizzleUserRepository(db).create(makeUser({}, USER_ID)));
    expectRight(await new DrizzleCategoryRepository(db).create(makeCategory({}, CATEGORY_ID)));
    expectRight(
      await new DrizzleProductRepository(db).create(makeProduct({ categoryId: CATEGORY_ID }, PRODUCT_ID)),
    );
    // Restaurados (makeOrder): o create não grava histórico, as linhas entram à mão.
    const orders = new DrizzleOrderRepository(db);
    await orders.create(orderRow(ORDER_ID, "00000000-0000-4000-8000-000000000031"));
    await orders.create(orderRow(OTHER_ORDER_ID, "00000000-0000-4000-8000-000000000032"));
  });

  it("devolve o histórico do pedido em ordem cronológica, pela hora do fato", async () => {
    // Gravadas fora de ordem: o PAID chegou primeiro, mas aconteceu depois.
    await insert(ORDER_ID, { status: "PAID", occurredAt: T1 }, { status: "PENDING", occurredAt: T0 });

    expect(await reader.findByOrder(ORDER_ID)).toEqual([
      { id: 2, status: OrderStatusEnum.Pending, reason: null, occurredAt: T0 },
      { id: 1, status: OrderStatusEnum.Paid, reason: null, occurredAt: T1 },
    ]);
  });

  it("no mesmo instante, desempata pelo id (ordem de gravação)", async () => {
    await insert(
      ORDER_ID,
      { status: "PENDING", occurredAt: T2 },
      { status: "PAYMENT_FAILED", occurredAt: T2, reason: "recusado" },
    );

    expect((await reader.findByOrder(ORDER_ID)).map((change) => change.status)).toEqual([
      OrderStatusEnum.Pending,
      OrderStatusEnum.PaymentFailed,
    ]);
  });

  it("só o pedido pedido; sem histórico → lista vazia", async () => {
    await insert(OTHER_ORDER_ID, { status: "PENDING", occurredAt: T0 });

    expect(await reader.findByOrder(ORDER_ID)).toEqual([]);
    expect(await reader.findByOrder(OTHER_ORDER_ID)).toHaveLength(1);
  });
});
