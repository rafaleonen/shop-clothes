import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { OrderStatusEnum } from "@/domain/enums/order.enums";
import { InsufficientStockError } from "@/domain/errors/stock.errors";
import { OrderPricingService } from "@/domain/services/order-pricing.service";
import { StockAllocationService } from "@/domain/services/stock-allocation.service";
import { UuidIdGenerator } from "@/infrastructure/crypto/uuid-id-generator";
import { orderItems, orders, outboxMessages, stockMovements } from "@/infrastructure/persistence/drizzle/schema";
import { DrizzleUnitOfWork } from "@/infrastructure/persistence/drizzle-unit-of-work";
import { createRepositories } from "@/infrastructure/persistence/repositories";
import { makeCart, makeCartLines } from "@test/factories/make-cart";
import { makeCategory } from "@test/factories/make-category";
import { makeProduct } from "@test/factories/make-product";
import { makeStockItem } from "@test/factories/make-stock-item";
import { makeUser } from "@test/factories/make-user";
import { FixedClock } from "@test/fakes/fixed-clock";
import { expectLeft, expectRight } from "@test/helpers/either";
import { startTestDatabase, type TestDatabase } from "@test/helpers/postgres";
import { money, sku, stockLevel } from "@test/helpers/value-objects";
import { InMemoryCartRepository } from "@test/repositories/in-memory-cart.repository";
import { PlaceOrder } from "./place-order.use-case";

const USER_ID = "00000000-0000-4000-8000-000000000001";
const CATEGORY_ID = "00000000-0000-4000-8000-000000000002";
const SHIRT_ID = "00000000-0000-4000-8000-000000000011";
const PANTS_ID = "00000000-0000-4000-8000-000000000012";

/**
 * O checkout no Postgres de verdade: a ordem das escritas respeita as FKs (o movimento de
 * reserva referencia o pedido) e tudo sai na mesma transação.
 */
describe("PlaceOrder (Postgres)", () => {
  let database: TestDatabase;
  let carts: InMemoryCartRepository;

  const place = () =>
    new PlaceOrder(
      carts,
      createRepositories(database.db).products,
      new DrizzleUnitOfWork(database.db),
      new OrderPricingService(),
      new StockAllocationService(),
      new UuidIdGenerator(),
      new FixedClock(),
    ).execute({ userId: USER_ID, cardLast4: "0001" });

  beforeAll(async () => {
    database = await startTestDatabase();
  }, 120_000);

  afterAll(async () => {
    await database.stop();
  });

  beforeEach(async () => {
    await database.truncate();
    const repositories = createRepositories(database.db);
    expectRight(await repositories.users.create(makeUser({}, USER_ID)));
    expectRight(await repositories.categories.create(makeCategory({}, CATEGORY_ID)));
    for (const product of [
      makeProduct({ categoryId: CATEGORY_ID }, SHIRT_ID),
      makeProduct({ categoryId: CATEGORY_ID, sku: sku("CAL-001"), price: money(15990) }, PANTS_ID),
    ]) {
      expectRight(await repositories.products.create(product));
    }
    expectRight(await repositories.stock.create(makeStockItem({}, SHIRT_ID)));
    expectRight(
      await repositories.stock.create(makeStockItem({ onHand: stockLevel(1) }, PANTS_ID)),
    );

    carts = new InMemoryCartRepository([
      makeCart({ lines: makeCartLines([[SHIRT_ID, 2], [PANTS_ID, 1]]) }, USER_ID),
    ]);
  });

  const rows = async () => ({
    orders: await database.db.select().from(orders),
    items: await database.db.select().from(orderItems),
    movements: await database.db.select().from(stockMovements),
    outbox: await database.db.select().from(outboxMessages),
  });

  it("grava pedido, itens, reservas e o evento juntos", async () => {
    const order = expectRight(await place());

    const saved = await rows();
    expect(saved.orders).toMatchObject([
      { id: order.id, status: OrderStatusEnum.Pending, totalCents: 2 * 4990 + 15990 },
    ]);
    expect(saved.items).toHaveLength(2);
    expect(saved.movements.map((m) => [m.productId, m.type, m.quantity, m.orderId]).sort()).toEqual(
      [
        [PANTS_ID, "RESERVE", 1, order.id],
        [SHIRT_ID, "RESERVE", 2, order.id],
      ].sort(),
    );
    expect(saved.outbox).toMatchObject([
      { aggregateType: "order", aggregateId: order.id, type: "order.created" },
    ]);

    const repositories = createRepositories(database.db);
    expect((await repositories.stock.findByProduct(PANTS_ID))?.available.value).toBe(0);
    expect(await carts.findByUserId(USER_ID)).toBeNull();
  });

  it("sem estoque para um item: nenhum pedido, reserva ou evento no banco", async () => {
    carts = new InMemoryCartRepository([
      makeCart({ lines: makeCartLines([[SHIRT_ID, 2], [PANTS_ID, 2]]) }, USER_ID),
    ]);

    expect(expectLeft(await place())).toBeInstanceOf(InsufficientStockError);

    expect(await rows()).toEqual({ orders: [], items: [], movements: [], outbox: [] });
    const shirtStock = await createRepositories(database.db).stock.findByProduct(SHIRT_ID);
    expect(shirtStock?.reserved.value).toBe(0);
  });
});
