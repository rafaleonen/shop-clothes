import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { Order } from "@/domain/entities/order.entity";
import { OrderStatusEnum } from "@/domain/enums/order.enums";
import { OrderVersionConflictError } from "@/domain/errors/order.errors";
import { makeCategory } from "@test/factories/make-category";
import { makeOrder } from "@test/factories/make-order";
import { makeOrderItem } from "@test/factories/make-order-item";
import { makeOrderLines } from "@test/factories/make-order-lines";
import { makeProduct } from "@test/factories/make-product";
import { makeUser } from "@test/factories/make-user";
import { expectLeft, expectRight } from "@test/helpers/either";
import { startTestDatabase, type TestDatabase } from "@test/helpers/postgres";
import {
  cardLast4,
  email,
  money,
  productName,
  quantity,
  sku,
} from "@test/helpers/value-objects";
import { orders } from "../drizzle/schema";
import { DrizzleCategoryRepository } from "./drizzle-category.repository";
import { DrizzleOrderRepository } from "./drizzle-order.repository";
import { DrizzleProductRepository } from "./drizzle-product.repository";
import { DrizzleUserRepository } from "./drizzle-user.repository";

const USER_ID = "00000000-0000-4000-8000-000000000001";
const CATEGORY_ID = "00000000-0000-4000-8000-000000000002";
const SHIRT_ID = "00000000-0000-4000-8000-000000000011";
const PANTS_ID = "00000000-0000-4000-8000-000000000012";
const MISSING_ID = "00000000-0000-4000-8000-0000000000ff";
const ORDER_ID = "00000000-0000-4000-8000-000000000021";
const SHIRT_ITEM_ID = "00000000-0000-4000-8000-000000000031";
const PANTS_ITEM_ID = "00000000-0000-4000-8000-000000000032";

const PLACED_AT = new Date("2026-01-01T10:00:00Z");
const T1 = new Date("2026-01-01T10:05:00.123Z");
const T2 = new Date("2026-01-01T11:00:00Z");
const T3 = new Date("2026-01-02T11:00:00Z");

const shirtItem = () =>
  makeOrderItem(
    {
      productId: SHIRT_ID,
      productName: productName("Camiseta Básica"),
      sku: sku("CAM-001"),
      unitPrice: money(4990),
      quantity: quantity(2),
    },
    SHIRT_ITEM_ID,
  );
const pantsItem = (productId = PANTS_ID) =>
  makeOrderItem(
    {
      productId,
      productName: productName("Calça Jeans"),
      sku: sku("CAL-001"),
      unitPrice: money(15990),
      quantity: quantity(1),
    },
    PANTS_ITEM_ID,
  );

/** Pedido recém-feito (com o evento OrderCreated pendente), como no checkout. */
const placeOrder = (items = [shirtItem(), pantsItem()]) =>
  Order.place(ORDER_ID, {
    userId: USER_ID,
    cardLast4: cardLast4("0001"),
    lines: makeOrderLines(items),
    now: PLACED_AT,
  });

describe("DrizzleOrderRepository", () => {
  let database: TestDatabase;
  let repository: DrizzleOrderRepository;

  /** Lê do banco; falha o teste se o pedido não existir. */
  const load = async (id = ORDER_ID): Promise<Order> => {
    const found = await repository.findById(id);
    if (!found) throw new Error(`pedido ${id} não está no banco`);
    return found;
  };

  beforeAll(async () => {
    database = await startTestDatabase();
    repository = new DrizzleOrderRepository(database.db);
  }, 120_000);

  afterAll(async () => {
    await database.stop();
  });

  beforeEach(async () => {
    await database.truncate();
    const { db } = database;
    expectRight(
      await new DrizzleUserRepository(db).create(makeUser({}, USER_ID)),
    );
    expectRight(
      await new DrizzleCategoryRepository(db).create(
        makeCategory({}, CATEGORY_ID),
      ),
    );
    const products = new DrizzleProductRepository(db);
    expectRight(
      await products.create(
        makeProduct({ categoryId: CATEGORY_ID, sku: sku("CAM-001") }, SHIRT_ID),
      ),
    );
    expectRight(
      await products.create(
        makeProduct({ categoryId: CATEGORY_ID, sku: sku("CAL-001") }, PANTS_ID),
      ),
    );
  });

  describe("create / findById", () => {
    it("grava e lê o pedido com os mesmos dados", async () => {
      await repository.create(placeOrder());

      const found = await load();

      expect(found.id).toBe(ORDER_ID);
      expect(found.userId).toBe(USER_ID);
      expect(found.status).toBe(OrderStatusEnum.Pending);
      expect(found.cardLast4.value).toBe("0001");
      expect(found.placedAt).toEqual(PLACED_AT);
      expect(found.paymentReference).toBeNull();
      expect(found.paidAt).toBeNull();
      expect(found.version).toBe(0);
      expect(found.total.cents).toBe(2 * 4990 + 15990);
    });

    it("lê os itens com o snapshot da compra, ordenados por SKU", async () => {
      await repository.create(placeOrder([shirtItem(), pantsItem()]));

      const items = (await load()).items.map((item) => ({
        id: item.id,
        productId: item.productId,
        productName: item.productName.value,
        sku: item.sku.value,
        unitPriceCents: item.unitPrice.cents,
        quantity: item.quantity.value,
      }));

      expect(items).toEqual([
        {
          id: PANTS_ITEM_ID,
          productId: PANTS_ID,
          productName: "Calça Jeans",
          sku: "CAL-001",
          unitPriceCents: 15990,
          quantity: 1,
        },
        {
          id: SHIRT_ITEM_ID,
          productId: SHIRT_ID,
          productName: "Camiseta Básica",
          sku: "CAM-001",
          unitPriceCents: 4990,
          quantity: 2,
        },
      ]);
    });

    it("grava total_cents calculado dos itens", async () => {
      await repository.create(placeOrder());

      const [row] = await database.db
        .select({ totalCents: orders.totalCents })
        .from(orders)
        .where(eq(orders.id, ORDER_ID));

      expect(row?.totalCents).toBe(25970);
    });

    it("não consome os eventos do pedido (ficam para o outbox)", async () => {
      const order = placeOrder();

      await repository.create(order);

      expect(order.pullEvents().map((e) => e.name)).toEqual(["order.created"]);
    });

    it("devolve null quando o pedido não existe", async () => {
      expect(await repository.findById(MISSING_ID)).toBeNull();
    });

    it("item com produto inexistente lança e não grava nem o pedido", async () => {
      await expect(
        repository.create(placeOrder([shirtItem(), pantsItem(MISSING_ID)])),
      ).rejects.toThrow();

      expect(await repository.findById(ORDER_ID)).toBeNull();
    });

    it("usuário inexistente lança", async () => {
      await expect(
        repository.create(makeOrder({ userId: MISSING_ID }, ORDER_ID)),
      ).rejects.toThrow();

      expect(await repository.findById(ORDER_ID)).toBeNull();
    });
  });

  describe("update", () => {
    it("grava a transição e incrementa a version", async () => {
      await repository.create(placeOrder());
      const order = await load();
      expectRight(order.markPaid("pay-123", T1));

      expectRight(await repository.update(order));

      const found = await load();
      expect(found.status).toBe(OrderStatusEnum.Paid);
      expect(found.paymentReference).toBe("pay-123");
      expect(found.paidAt).toEqual(T1);
      expect(found.version).toBe(1);
      expect(found.placedAt).toEqual(PLACED_AT);
      expect(found.items.map((i) => i.id)).toEqual([
        PANTS_ITEM_ID,
        SHIRT_ITEM_ID,
      ]);
    });

    it("ciclo completo recarregando a cada passo", async () => {
      await repository.create(placeOrder());

      const paid = await load();
      expectRight(paid.markPaid("pay-123", T1));
      expectRight(await repository.update(paid));

      const shipped = await load();
      expectRight(shipped.ship(T2));
      expectRight(await repository.update(shipped));

      const delivered = await load();
      expectRight(delivered.deliver(T3));
      expectRight(await repository.update(delivered));

      const found = await load();
      expect(found.status).toBe(OrderStatusEnum.Delivered);
      expect(found.paidAt).toEqual(T1);
      expect(found.shippedAt).toEqual(T2);
      expect(found.deliveredAt).toEqual(T3);
      expect(found.version).toBe(3);
    });

    it("grava falha de entrega e estorno", async () => {
      await repository.create(placeOrder());
      for (const step of [
        (o: Order) => o.markPaid("pay-123", T1),
        (o: Order) => o.ship(T2),
        (o: Order) => o.markDeliveryFailed("endereço não encontrado", T3),
        (o: Order) => o.markRefunded("ref-456", T3),
      ]) {
        const order = await load();
        expectRight(step(order));
        expectRight(await repository.update(order));
      }

      const found = await load();
      expect(found.status).toBe(OrderStatusEnum.Refunded);
      expect(found.failureReason).toBe("endereço não encontrado");
      expect(found.deliveryFailedAt).toEqual(T3);
      expect(found.refundReference).toBe("ref-456");
      expect(found.refundedAt).toEqual(T3);
      expect(found.version).toBe(4);
    });

    it("não altera userId nem placedAt, mesmo se a entidade vier diferente", async () => {
      const otherUserId = "00000000-0000-4000-8000-000000000003";
      expectRight(
        await new DrizzleUserRepository(database.db).create(
          makeUser({ email: email("joao@example.com") }, otherUserId),
        ),
      );
      await repository.create(placeOrder());

      expectRight(
        await repository.update(
          makeOrder(
            {
              userId: otherUserId,
              placedAt: new Date("2030-01-01T00:00:00Z"),
              lines: makeOrderLines([shirtItem(), pantsItem()]),
              status: OrderStatusEnum.Paid,
              paymentReference: "pay-123",
              paidAt: T1,
            },
            ORDER_ID,
          ),
        ),
      );

      const found = await load();
      expect(found.status).toBe(OrderStatusEnum.Paid);
      expect(found.userId).toBe(USER_ID);
      expect(found.placedAt).toEqual(PLACED_AT);
    });

    it("dois processos com o mesmo pedido: só o primeiro grava", async () => {
      await repository.create(placeOrder());
      const first = await load();
      const second = await load();
      expectRight(first.markPaid("pay-123", T1));
      expectRight(second.markPaymentFailed("sem saldo", T2));

      expectRight(await repository.update(first));
      const error = expectLeft(await repository.update(second));

      expect(error).toBeInstanceOf(OrderVersionConflictError);
      expect(error).toMatchObject({ code: "order_version_conflict" });
      const found = await load();
      expect(found.status).toBe(OrderStatusEnum.Paid);
      expect(found.failureReason).toBeNull();
      expect(found.failedAt).toBeNull();
      expect(found.version).toBe(1);
    });

    it("a mesma instância não grava duas vezes: fica com a version antiga", async () => {
      await repository.create(placeOrder());
      const order = await load();
      expectRight(order.markPaid("pay-123", T1));
      expectRight(await repository.update(order));

      expectRight(order.ship(T2));
      const error = expectLeft(await repository.update(order));

      expect(error).toBeInstanceOf(OrderVersionConflictError);
      expect((await load()).status).toBe(OrderStatusEnum.Paid);
    });

    it("pedido inexistente devolve OrderVersionConflictError", async () => {
      const error = expectLeft(
        await repository.update(makeOrder({ userId: USER_ID }, MISSING_ID)),
      );

      expect(error).toBeInstanceOf(OrderVersionConflictError);
      expect(await repository.findById(MISSING_ID)).toBeNull();
    });
  });
});
