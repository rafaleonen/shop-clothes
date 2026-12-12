import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { asc } from "drizzle-orm";
import { OrderStatusEnum } from "@/domain/enums/order.enums";
import { OrderPricingService } from "@/domain/services/order-pricing.service";
import { StockAllocationService } from "@/domain/services/stock-allocation.service";
import { UuidIdGenerator } from "@/infrastructure/crypto/uuid-id-generator";
import { inboxMessages, outboxMessages, stockMovements } from "@/infrastructure/persistence/drizzle/schema";
import { DrizzleUnitOfWork } from "@/infrastructure/persistence/drizzle-unit-of-work";
import { createRepositories } from "@/infrastructure/persistence/repositories";
import { makeCart, makeCartLines } from "@test/factories/make-cart";
import { makeCategory } from "@test/factories/make-category";
import { makeProduct } from "@test/factories/make-product";
import { makeStockItem } from "@test/factories/make-stock-item";
import { makeUser } from "@test/factories/make-user";
import { FixedClock } from "@test/fakes/fixed-clock";
import { SpyLogger } from "@test/fakes/spy-logger";
import { expectRight } from "@test/helpers/either";
import { startTestDatabase, type TestDatabase } from "@test/helpers/postgres";
import { InMemoryCartRepository } from "@test/repositories/in-memory-cart.repository";
import { DeliverOrder } from "./deliver-order.use-case";
import { MarkOrderPaid } from "./mark-order-paid.use-case";
import { PlaceOrder } from "./place-order.use-case";
import { ShipOrder } from "./ship-order.use-case";

const USER_ID = "00000000-0000-4000-8000-000000000001";
const CATEGORY_ID = "00000000-0000-4000-8000-000000000002";
const SHIRT_ID = "00000000-0000-4000-8000-000000000011";
const EVENT = (n: number) => `00000000-0000-4000-8000-0000000009${String(n).padStart(2, "0")}`;

/** O ciclo feliz no Postgres de verdade: checkout → pago (COMMIT do estoque) → enviado → entregue. */
describe("transições do pedido (Postgres)", () => {
  let database: TestDatabase;

  const deps = () => ({
    unitOfWork: new DrizzleUnitOfWork(database.db),
    clock: new FixedClock(),
    logger: new SpyLogger(),
  });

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
    expectRight(await repositories.products.create(makeProduct({ categoryId: CATEGORY_ID }, SHIRT_ID)));
    expectRight(await repositories.stock.create(makeStockItem({}, SHIRT_ID))); // 10 no físico
  });

  it("PENDING → PAID → SHIPPED → DELIVERED, com estoque, inbox e um evento por transição", async () => {
    const repositories = createRepositories(database.db);
    const { order } = expectRight(
      await new PlaceOrder({
        carts: new InMemoryCartRepository([makeCart({ lines: makeCartLines([[SHIRT_ID, 2]]) }, USER_ID)]),
        products: repositories.products,
        orders: repositories.orders,
        idempotencyKeys: repositories.idempotencyKeys,
        unitOfWork: new DrizzleUnitOfWork(database.db),
        pricing: new OrderPricingService(),
        allocation: new StockAllocationService(),
        idGenerator: new UuidIdGenerator(),
        clock: new FixedClock(),
      }).execute({ userId: USER_ID, cardLast4: "0001" }),
    );
    const trigger = (n: number, consumer: string) => ({
      eventId: EVENT(n),
      consumer,
      orderId: order.id,
      occurredAt: new Date(Date.UTC(2026, 0, 1, 12 + n)),
    });

    expect(
      expectRight(
        await new MarkOrderPaid(deps(), new StockAllocationService()).execute({
          ...trigger(1, "api.payment"),
          paymentReference: "pay-123",
        }),
      ),
    ).toBe("applied");
    // O envio é um comando do painel: sem mensagem, a hora é a do relógio da api.
    const shipped = expectRight(
      await new ShipOrder(deps(), repositories.orders).execute({ orderId: order.id }),
    );
    expect(shipped.status).toBe(OrderStatusEnum.Shipped);
    expect(expectRight(await new DeliverOrder(deps()).execute(trigger(3, "api.delivery-delivered")))).toBe(
      "applied",
    );
    // Reentrega da última mensagem: a inbox barra.
    expect(expectRight(await new DeliverOrder(deps()).execute(trigger(3, "api.delivery-delivered")))).toBe(
      "duplicate",
    );

    expect(await repositories.orders.findById(order.id)).toMatchObject({
      status: OrderStatusEnum.Delivered,
      paymentReference: "pay-123",
      version: 3,
      paidAt: new Date(Date.UTC(2026, 0, 1, 13)),
      deliveredAt: new Date(Date.UTC(2026, 0, 1, 15)),
    });
    expect(await repositories.stock.findByProduct(SHIRT_ID)).toMatchObject({
      onHand: { value: 8 },
      reserved: { value: 0 },
    });
    const movements = await database.db.select().from(stockMovements).orderBy(asc(stockMovements.id));
    expect(movements.map((m) => [m.type, m.quantity])).toEqual([
      ["RESERVE", 2],
      ["COMMIT", 2],
    ]);
    const events = await database.db.select().from(outboxMessages).orderBy(asc(outboxMessages.createdAt));
    expect(events.map((e) => e.type).sort()).toEqual(
      ["order.created", "order.delivered", "order.paid", "order.shipped"].sort(),
    );
    expect(await database.db.select().from(inboxMessages)).toHaveLength(2); // pago e entregue
  });
});
