import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { LockTimeoutError } from "@/application/errors/lock-timeout.error";
import { createDatabase } from "@/infrastructure/persistence/client";
import { IdempotencyKeyReusedError } from "@/application/errors/idempotency.errors";
import { OrderStatusEnum } from "@/domain/enums/order.enums";
import { InsufficientStockError } from "@/domain/errors/stock.errors";
import { OrderPricingService } from "@/domain/services/order-pricing.service";
import { StockAllocationService } from "@/domain/services/stock-allocation.service";
import { UuidIdGenerator } from "@/infrastructure/crypto/uuid-id-generator";
import {
  idempotencyKeys,
  orderItems,
  orders,
  outboxMessages,
  stockMovements,
} from "@/infrastructure/persistence/drizzle/schema";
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
import { email, money, sku, stockLevel } from "@test/helpers/value-objects";
import { InMemoryCartRepository } from "@test/repositories/in-memory-cart.repository";
import { PlaceOrder } from "./place-order.use-case";

const USER_ID = "00000000-0000-4000-8000-000000000001";
const OTHER_USER_ID = "00000000-0000-4000-8000-000000000003";
const CATEGORY_ID = "00000000-0000-4000-8000-000000000002";
const SHIRT_ID = "00000000-0000-4000-8000-000000000011";
const PANTS_ID = "00000000-0000-4000-8000-000000000012";

/**
 * O checkout no Postgres de verdade: a ordem das escritas respeita as FKs (o movimento de
 * reserva referencia o pedido), tudo sai na mesma transação e o lock pessimista do estoque
 * serializa checkouts concorrentes.
 */
describe("PlaceOrder (Postgres)", () => {
  let database: TestDatabase;
  let carts: InMemoryCartRepository;

  const place = (input: { userId?: string; idempotencyKey?: string; cardLast4?: string } = {}) => {
    const repositories = createRepositories(database.db);
    return new PlaceOrder({
      carts,
      products: repositories.products,
      orders: repositories.orders,
      idempotencyKeys: repositories.idempotencyKeys,
      unitOfWork: new DrizzleUnitOfWork(database.db),
      pricing: new OrderPricingService(),
      allocation: new StockAllocationService(),
      idGenerator: new UuidIdGenerator(),
      clock: new FixedClock(),
    }).execute({ userId: USER_ID, cardLast4: "0001", ...input });
  };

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
    expectRight(
      await repositories.users.create(makeUser({ email: email("outra@example.com") }, OTHER_USER_ID)),
    );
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
    keys: await database.db.select().from(idempotencyKeys),
  });

  it("grava pedido, itens, reservas e o evento juntos", async () => {
    const { order } = expectRight(await place());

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

    expect(expectLeft(await place({ idempotencyKey: "k-1" }))).toBeInstanceOf(InsufficientStockError);

    expect(await rows()).toEqual({ orders: [], items: [], movements: [], outbox: [], keys: [] });
    const shirtStock = await createRepositories(database.db).stock.findByProduct(SHIRT_ID);
    expect(shirtStock?.reserved.value).toBe(0);
  });

  it("dois checkouts simultâneos da última unidade: o lock serializa, um leva e o outro recebe InsufficientStockError", async () => {
    carts = new InMemoryCartRepository([
      makeCart({ lines: makeCartLines([[PANTS_ID, 1]]) }, USER_ID),
      makeCart({ lines: makeCartLines([[PANTS_ID, 1]]) }, OTHER_USER_ID),
    ]);

    const results = await Promise.all([place(), place({ userId: OTHER_USER_ID })]);

    expect(results.filter((r) => r.isRight())).toHaveLength(1);
    const [failure] = results.filter((r) => r.isLeft());
    expect(failure?.value).toBeInstanceOf(InsufficientStockError);
    const pants = await createRepositories(database.db).stock.findByProduct(PANTS_ID);
    expect(pants).toMatchObject({ reserved: { value: 1 }, onHand: { value: 1 } });
    expect((await rows()).orders).toHaveLength(1);
  });

  it("mesma Idempotency-Key em duas requisições simultâneas: um pedido só, as duas respostas apontam para ele", async () => {
    const results = await Promise.all([
      place({ idempotencyKey: "checkout-1" }),
      place({ idempotencyKey: "checkout-1" }),
    ]);

    const placed = results.map((r) => expectRight(r));
    expect(placed.map((p) => p.replayed).sort()).toEqual([false, true]);
    expect(placed[0]?.order.id).toBe(placed[1]?.order.id);
    const saved = await rows();
    expect(saved.orders).toHaveLength(1);
    expect(saved.outbox).toHaveLength(1);
    expect(saved.keys).toMatchObject([
      { userId: USER_ID, scope: "place_order", key: "checkout-1", resourceId: placed[0]?.order.id },
    ]);
  });

  it("repetir uma chave já usada com outro cartão → IdempotencyKeyReusedError", async () => {
    expectRight(await place({ idempotencyKey: "checkout-1" }));

    expect(
      expectLeft(await place({ idempotencyKey: "checkout-1", cardLast4: "0002" })),
    ).toBeInstanceOf(IdempotencyKeyReusedError);
    expect((await rows()).orders).toHaveLength(1);
  });

  it("saldo travado além do lock_timeout → LockTimeoutError, sem pedido; o carrinho fica", async () => {
    const shortTimeout = createDatabase({ url: database.url, lockTimeoutMs: 200 });
    let release!: () => void;
    const holding = new Promise<void>((resolve) => (release = resolve));
    let locked!: () => void;
    const lockTaken = new Promise<void>((resolve) => (locked = resolve));

    // Outra transação (ex.: um ajuste do painel demorado) segura o saldo da calça.
    const holder = database.db.transaction(async (tx) => {
      await createRepositories(tx).stock.findByProductForUpdate(PANTS_ID);
      locked();
      await holding;
    });
    await lockTaken;

    try {
      const repositories = createRepositories(shortTimeout.db);
      const checkout = new PlaceOrder({
        carts,
        products: repositories.products,
        orders: repositories.orders,
        idempotencyKeys: repositories.idempotencyKeys,
        unitOfWork: new DrizzleUnitOfWork(shortTimeout.db),
        pricing: new OrderPricingService(),
        allocation: new StockAllocationService(),
        idGenerator: new UuidIdGenerator(),
        clock: new FixedClock(),
      }).execute({ userId: USER_ID, cardLast4: "0001", idempotencyKey: "k-1" });

      await expect(checkout).rejects.toBeInstanceOf(LockTimeoutError);
    } finally {
      release();
      await holder;
      await shortTimeout.close();
    }

    expect(await rows()).toMatchObject({ orders: [], movements: [], outbox: [], keys: [] });
    expect(await carts.findByUserId(USER_ID)).not.toBeNull();
  });
});
