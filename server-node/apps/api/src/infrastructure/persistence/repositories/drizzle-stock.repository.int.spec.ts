import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { asc, sql } from "drizzle-orm";
import { StockItem } from "@/domain/entities/stock-item.entity";
import { StockMovementEnum } from "@/domain/enums/stock.enums";
import { ProductNotFoundError } from "@/domain/errors/product.errors";
import {
  StockMovementAlreadyRecordedError,
  StockVersionConflictError,
} from "@/domain/errors/stock.errors";
import { makeCategory } from "@test/factories/make-category";
import { makeOrder } from "@test/factories/make-order";
import { makeOrderItem } from "@test/factories/make-order-item";
import { makeOrderLines } from "@test/factories/make-order-lines";
import { makeProduct } from "@test/factories/make-product";
import { makeStockItem } from "@test/factories/make-stock-item";
import { makeUser } from "@test/factories/make-user";
import { expectLeft, expectRight } from "@test/helpers/either";
import { startTestDatabase, type TestDatabase } from "@test/helpers/postgres";
import { quantity, sku, stockLevel } from "@test/helpers/value-objects";
import { stockMovements } from "../drizzle/schema";
import { DrizzleCategoryRepository } from "./drizzle-category.repository";
import { DrizzleOrderRepository } from "./drizzle-order.repository";
import { DrizzleProductRepository } from "./drizzle-product.repository";
import { DrizzleStockRepository } from "./drizzle-stock.repository";
import { DrizzleUserRepository } from "./drizzle-user.repository";

const USER_ID = "00000000-0000-4000-8000-000000000001";
const CATEGORY_ID = "00000000-0000-4000-8000-000000000002";
const SHIRT_ID = "00000000-0000-4000-8000-000000000011";
const PANTS_ID = "00000000-0000-4000-8000-000000000012";
const MISSING_ID = "00000000-0000-4000-8000-0000000000ff";
const ORDER_1 = "00000000-0000-4000-8000-000000000021";
const ORDER_2 = "00000000-0000-4000-8000-000000000022";

const T1 = new Date("2026-01-01T10:00:00Z");
const T2 = new Date("2026-01-01T11:00:00.123Z");

/** Estoque já gravado: 10 no físico, `reserved` separado. */
const stockOf = (productId: string, reserved = 0) =>
  makeStockItem(
    { onHand: stockLevel(10), reserved: stockLevel(reserved) },
    productId,
  );

describe("DrizzleStockRepository", () => {
  let database: TestDatabase;
  let repository: DrizzleStockRepository;

  /** Lê do banco; falha o teste se o produto não tiver estoque. */
  const load = async (productId = SHIRT_ID): Promise<StockItem> => {
    const found = await repository.findByProduct(productId);
    if (!found) throw new Error(`estoque de ${productId} não está no banco`);
    return found;
  };

  /** Os movimentos gravados (o repositório só escreve; a leitura é direta na tabela). */
  const movements = async () =>
    (
      await database.db
        .select()
        .from(stockMovements)
        .orderBy(asc(stockMovements.id))
    ).map(({ productId, type, quantity, orderId, occurredAt }) => ({
      productId,
      type,
      quantity,
      orderId,
      occurredAt: new Date(occurredAt),
    }));

  const saldo = async (productId = SHIRT_ID) => {
    const item = await load(productId);
    return {
      onHand: item.onHand.value,
      reserved: item.reserved.value,
      version: item.version,
    };
  };

  beforeAll(async () => {
    database = await startTestDatabase();
    repository = new DrizzleStockRepository(database.db);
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
    // stock_movements.order_id tem FK para orders.
    const orders = new DrizzleOrderRepository(db);
    for (const [orderId, itemId] of [
      [ORDER_1, "00000000-0000-4000-8000-000000000031"],
      [ORDER_2, "00000000-0000-4000-8000-000000000032"],
    ] as const) {
      await orders.create(
        makeOrder(
          {
            userId: USER_ID,
            lines: makeOrderLines([
              makeOrderItem({ productId: SHIRT_ID }, itemId),
            ]),
          },
          orderId,
        ),
      );
    }
  });

  describe("create / findByProduct", () => {
    it("grava o saldo inicial com reserved zero e version 0", async () => {
      expectRight(
        await repository.create(
          StockItem.create(SHIRT_ID, {
            productId: SHIRT_ID,
            initialOnHand: stockLevel(7),
          }),
        ),
      );

      const found = await load();
      expect(found.id).toBe(SHIRT_ID);
      expect(found.productId).toBe(SHIRT_ID);
      expect(await saldo()).toEqual({ onHand: 7, reserved: 0, version: 0 });
      expect(await movements()).toEqual([]);
    });

    it("grava os movimentos pendentes junto com o saldo", async () => {
      const item = StockItem.create(SHIRT_ID, {
        productId: SHIRT_ID,
        initialOnHand: stockLevel(0),
      });
      item.restock(quantity(5), T1);

      expectRight(await repository.create(item));

      expect(await saldo()).toEqual({ onHand: 5, reserved: 0, version: 0 });
      expect(await movements()).toEqual([
        {
          productId: SHIRT_ID,
          type: StockMovementEnum.Adjust,
          quantity: 5,
          orderId: null,
          occurredAt: T1,
        },
      ]);
    });

    it("devolve null quando o produto não tem estoque", async () => {
      expect(await repository.findByProduct(SHIRT_ID)).toBeNull();
    });

    it("produto inexistente devolve ProductNotFoundError e não grava nada", async () => {
      const item = makeStockItem({}, MISSING_ID);
      item.restock(quantity(1), T1);

      const error = expectLeft(await repository.create(item));

      expect(error).toBeInstanceOf(ProductNotFoundError);
      expect(error).toMatchObject({ code: "product_not_found" });
      expect(await repository.findByProduct(MISSING_ID)).toBeNull();
      expect(await movements()).toEqual([]);
    });

    it("produto que já tem estoque (PK duplicada) lança", async () => {
      expectRight(await repository.create(stockOf(SHIRT_ID)));

      await expect(repository.create(stockOf(SHIRT_ID))).rejects.toThrow();
    });

    it("falha nos movimentos desfaz o saldo", async () => {
      const item = stockOf(SHIRT_ID);
      // pedido inexistente: viola stock_movements_order_id_fkey
      expectRight(item.reserve(MISSING_ID, quantity(1), T1));

      await expect(repository.create(item)).rejects.toThrow();

      expect(await repository.findByProduct(SHIRT_ID)).toBeNull();
    });
  });

  describe("findByProducts", () => {
    beforeEach(async () => {
      expectRight(await repository.create(stockOf(SHIRT_ID)));
      expectRight(await repository.create(stockOf(PANTS_ID, 2)));
    });

    it("lista vazia devolve lista vazia", async () => {
      expect(await repository.findByProducts([])).toEqual([]);
    });

    it("devolve os saldos pedidos, sem repetir e ignorando produtos sem estoque", async () => {
      const found = await repository.findByProducts([
        PANTS_ID,
        SHIRT_ID,
        PANTS_ID,
        MISSING_ID,
      ]);

      expect(
        found
          .map((s) => [s.productId, s.reserved.value] as const)
          .sort(([a], [b]) => a.localeCompare(b)),
      ).toEqual([
        [SHIRT_ID, 0],
        [PANTS_ID, 2],
      ]);
    });
  });

  describe("findBy...ForUpdate (lock pessimista)", () => {
    beforeEach(async () => {
      expectRight(await repository.create(stockOf(SHIRT_ID)));
      expectRight(await repository.create(stockOf(PANTS_ID, 2)));
    });

    it("devolve os saldos em ordem de product_id, sem repetir; lista vazia → []", async () => {
      const found = await database.db.transaction((tx) =>
        new DrizzleStockRepository(tx).findByProductsForUpdate([PANTS_ID, SHIRT_ID, PANTS_ID, MISSING_ID]),
      );

      expect(found.map((s) => s.productId)).toEqual([SHIRT_ID, PANTS_ID].sort());
      expect(await repository.findByProductsForUpdate([])).toEqual([]);
      expect(await repository.findByProductForUpdate(MISSING_ID)).toBeNull();
    });

    it("outra transação que trava a mesma linha espera o commit e lê o saldo já atualizado", async () => {
      let release!: () => void;
      const holding = new Promise<void>((resolve) => (release = resolve));
      let locked!: () => void;
      const firstLocked = new Promise<void>((resolve) => (locked = resolve));

      const first = database.db.transaction(async (tx) => {
        const repo = new DrizzleStockRepository(tx);
        const item = await repo.findByProductForUpdate(SHIRT_ID);
        locked();
        await holding;
        expectRight(item!.reserve(ORDER_1, quantity(3), T1));
        expectRight(await repo.update(item!));
      });
      await firstLocked;

      let secondRead = false;
      const second = database.db.transaction(async (tx) => {
        const item = await new DrizzleStockRepository(tx).findByProductForUpdate(SHIRT_ID);
        secondRead = true;
        return item;
      });
      await new Promise((resolve) => setTimeout(resolve, 200));
      expect(secondRead).toBe(false); // esperando o lock

      release();
      await first;

      expect((await second)?.reserved.value).toBe(3);
    });
  });

  describe("update", () => {
    beforeEach(async () => {
      expectRight(await repository.create(stockOf(SHIRT_ID)));
    });

    it("grava saldo e movimentos e incrementa a version", async () => {
      const item = await load();
      expectRight(item.reserve(ORDER_1, quantity(3), T1));
      expectRight(item.reserve(ORDER_2, quantity(2), T2));

      expectRight(await repository.update(item));

      expect(await saldo()).toEqual({ onHand: 10, reserved: 5, version: 1 });
      expect(await movements()).toEqual([
        {
          productId: SHIRT_ID,
          type: StockMovementEnum.Reserve,
          quantity: 3,
          orderId: ORDER_1,
          occurredAt: T1,
        },
        {
          productId: SHIRT_ID,
          type: StockMovementEnum.Reserve,
          quantity: 2,
          orderId: ORDER_2,
          occurredAt: T2,
        },
      ]);
    });

    it("reserva, confirma e baixa recarregando a cada passo", async () => {
      const reserved = await load();
      expectRight(reserved.reserve(ORDER_1, quantity(3), T1));
      expectRight(await repository.update(reserved));

      const committed = await load();
      expectRight(committed.commit(ORDER_1, quantity(3), T2));
      expectRight(await repository.update(committed));

      const writtenOff = await load();
      expectRight(writtenOff.writeOff(quantity(1), T2));
      expectRight(await repository.update(writtenOff));

      expect(await saldo()).toEqual({ onHand: 6, reserved: 0, version: 3 });
      expect((await movements()).map((m) => [m.type, m.quantity])).toEqual([
        [StockMovementEnum.Reserve, 3],
        [StockMovementEnum.Commit, 3],
        [StockMovementEnum.Adjust, -1],
      ]);
    });

    it("sem movimentos pendentes grava só o saldo", async () => {
      expectRight(
        await repository.update(
          makeStockItem(
            { onHand: stockLevel(20), reserved: stockLevel(0), version: 0 },
            SHIRT_ID,
          ),
        ),
      );

      expect(await saldo()).toEqual({ onHand: 20, reserved: 0, version: 1 });
      expect(await movements()).toEqual([]);
    });

    it("dois processos com o mesmo saldo: só o primeiro grava", async () => {
      const first = await load();
      const second = await load();
      expectRight(first.reserve(ORDER_1, quantity(8), T1));
      expectRight(second.reserve(ORDER_2, quantity(8), T1));

      expectRight(await repository.update(first));
      const error = expectLeft(await repository.update(second));

      expect(error).toBeInstanceOf(StockVersionConflictError);
      expect(error).toMatchObject({
        code: "stock_version_conflict",
        productId: SHIRT_ID,
        expectedVersion: 0,
      });
      expect(await saldo()).toEqual({ onHand: 10, reserved: 8, version: 1 });
      expect((await movements()).map((m) => m.orderId)).toEqual([ORDER_1]);
    });

    it("a mesma instância não grava duas vezes: fica com a version antiga", async () => {
      const item = await load();
      expectRight(item.reserve(ORDER_1, quantity(1), T1));
      expectRight(await repository.update(item));

      expectRight(item.reserve(ORDER_2, quantity(1), T2));
      const error = expectLeft(await repository.update(item));

      expect(error).toBeInstanceOf(StockVersionConflictError);
      expect(await saldo()).toEqual({ onHand: 10, reserved: 1, version: 1 });
    });

    it("produto sem estoque devolve StockVersionConflictError", async () => {
      const error = expectLeft(await repository.update(stockOf(PANTS_ID)));

      expect(error).toBeInstanceOf(StockVersionConflictError);
      expect(await repository.findByProduct(PANTS_ID)).toBeNull();
    });

    it("movimento repetido devolve StockMovementAlreadyRecordedError e não altera o saldo", async () => {
      const first = await load();
      expectRight(first.reserve(ORDER_1, quantity(2), T1));
      expectRight(await repository.update(first));

      // Reentrega: a mesma reserva do mesmo pedido, sobre o saldo já atualizado.
      const retry = await load();
      expectRight(retry.reserve(ORDER_1, quantity(2), T2));
      const error = expectLeft(await repository.update(retry));

      expect(error).toBeInstanceOf(StockMovementAlreadyRecordedError);
      expect(error).toMatchObject({
        code: "stock_movement_already_recorded",
        productId: SHIRT_ID,
      });
      expect(await saldo()).toEqual({ onHand: 10, reserved: 2, version: 1 });
      expect(await movements()).toHaveLength(1);
    });

    it("liberar a mesma reserva duas vezes não devolve o estoque em dobro", async () => {
      const reserved = await load();
      expectRight(reserved.reserve(ORDER_1, quantity(2), T1));
      expectRight(reserved.reserve(ORDER_2, quantity(2), T1));
      expectRight(await repository.update(reserved));

      const release = await load();
      expectRight(release.release(ORDER_1, quantity(2), T2));
      expectRight(await repository.update(release));

      const duplicate = await load();
      expectRight(duplicate.release(ORDER_1, quantity(2), T2));
      const error = expectLeft(await repository.update(duplicate));

      expect(error).toBeInstanceOf(StockMovementAlreadyRecordedError);
      expect(await saldo()).toEqual({ onHand: 10, reserved: 2, version: 2 });
    });

    it("outras violações sobem como exceção e desfazem o saldo", async () => {
      const item = await load();
      expectRight(item.reserve(MISSING_ID, quantity(1), T1));

      await expect(repository.update(item)).rejects.toThrow();

      expect(await saldo()).toEqual({ onHand: 10, reserved: 0, version: 0 });
      expect(await movements()).toEqual([]);
    });

    it("dentro de uma transação, um left desfaz só o savepoint", async () => {
      const first = await load();
      expectRight(first.reserve(ORDER_1, quantity(2), T1));
      expectRight(await repository.update(first));

      await database.db.transaction(async (tx) => {
        const inTx = new DrizzleStockRepository(tx);
        const retry = await inTx.findByProduct(SHIRT_ID);
        if (!retry) throw new Error("estoque sumiu");
        expectRight(retry.reserve(ORDER_1, quantity(2), T2));

        expect(expectLeft(await inTx.update(retry))).toBeInstanceOf(
          StockMovementAlreadyRecordedError,
        );
        // A transação externa continua utilizável depois do left.
        await expect(tx.execute(sql`SELECT 1`)).resolves.toBeDefined();
      });

      expect(await saldo()).toEqual({ onHand: 10, reserved: 2, version: 1 });
    });
  });
});
