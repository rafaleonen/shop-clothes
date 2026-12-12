import { beforeEach, describe, expect, it } from "vitest";
import { left, type Either } from "@/core/either";
import { IdempotencyKeyReusedError } from "@/application/errors/idempotency.errors";
import type { IdempotencyKeyRef, IdempotencyRecord } from "@/application/ports/idempotency";
import type { StockItem } from "@/domain/entities/stock-item.entity";
import { OrderStatusEnum } from "@/domain/enums/order.enums";
import { EmptyCartError } from "@/domain/errors/cart.errors";
import {
  ProductNotFoundError,
  ProductUnavailableError,
} from "@/domain/errors/product.errors";
import { InvalidValueError } from "@/domain/errors/shared.errors";
import {
  InsufficientStockError,
  StockVersionConflictError,
} from "@/domain/errors/stock.errors";
import type { StockUpdateError } from "@/domain/repositories/stock.repository";
import { OrderPricingService } from "@/domain/services/order-pricing.service";
import { StockAllocationService } from "@/domain/services/stock-allocation.service";
import { makeCart, makeCartLines } from "@test/factories/make-cart";
import { makeOrder } from "@test/factories/make-order";
import { makeProduct } from "@test/factories/make-product";
import { makeStockItem } from "@test/factories/make-stock-item";
import { FixedClock } from "@test/fakes/fixed-clock";
import { InMemoryUnitOfWork } from "@test/fakes/in-memory-unit-of-work";
import { SequentialIdGenerator } from "@test/fakes/sequential-id-generator";
import { SpyOrderMetrics } from "@test/fakes/spy-order-metrics";
import { expectLeft, expectRight } from "@test/helpers/either";
import { cardLast4, money, productName, sku, stockLevel } from "@test/helpers/value-objects";
import { InMemoryCartRepository } from "@test/repositories/in-memory-cart.repository";
import { InMemoryIdempotencyRepository } from "@test/repositories/in-memory-idempotency.repository";
import { InMemoryOrderRepository } from "@test/repositories/in-memory-order.repository";
import { InMemoryOutboxRepository } from "@test/repositories/in-memory-outbox.repository";
import { InMemoryProductRepository } from "@test/repositories/in-memory-product.repository";
import { InMemoryStockRepository } from "@test/repositories/in-memory-stock.repository";
import { PLACE_ORDER_SCOPE, PlaceOrder } from "./place-order.use-case";

const NOW = new Date("2026-01-01T10:00:00Z");
const USER = "user-1";
const KEY = "checkout-abc";

/** Uma escrita sem lock alterou o saldo: o update falha pela version (o que o lock impede). */
class ConflictingStockRepository extends InMemoryStockRepository {
  override update(stockItem: StockItem): Promise<Either<StockUpdateError, void>> {
    stockItem.pullMovements();
    return Promise.resolve(left(new StockVersionConflictError(stockItem.productId, stockItem.version)));
  }
}

/**
 * Simula a corrida: na checagem antes da transação a chave ainda não existe (a outra requisição
 * não terminou); quando esta tenta registrar, a outra já commitou o pedido.
 */
class RacingIdempotencyRepository extends InMemoryIdempotencyRepository {
  private hidden = true;
  constructor(private readonly winner: IdempotencyRecord) {
    super([winner]);
  }
  override find(ref: IdempotencyKeyRef) {
    if (this.hidden) {
      this.hidden = false;
      return Promise.resolve(null);
    }
    return super.find(ref);
  }
  get winnerOrderId() {
    return this.winner.resourceId;
  }
}

describe("PlaceOrder", () => {
  let carts: InMemoryCartRepository;
  let products: InMemoryProductRepository;
  let orders: InMemoryOrderRepository;
  let outbox: InMemoryOutboxRepository;
  let stock: InMemoryStockRepository;
  let idempotencyKeys: InMemoryIdempotencyRepository;
  let uow: InMemoryUnitOfWork;
  let metrics: SpyOrderMetrics;

  const makeSut = () => {
    uow = new InMemoryUnitOfWork({ products, orders, outbox, stock, idempotencyKeys });
    return new PlaceOrder({
      carts,
      products,
      orders,
      idempotencyKeys,
      unitOfWork: uow,
      pricing: new OrderPricingService(),
      allocation: new StockAllocationService(),
      idGenerator: new SequentialIdGenerator(),
      clock: new FixedClock(NOW),
      metrics,
    });
  };

  const place = (input: { cardLast4?: string; idempotencyKey?: string } = {}) =>
    makeSut().execute({ userId: USER, cardLast4: "0001", ...input });

  /** Nada foi gravado e o carrinho continua lá. */
  const expectNothingChanged = async () => {
    expect(orders.items).toEqual([]);
    expect(outbox.items).toEqual([]);
    expect(stock.movements).toEqual([]);
    expect(idempotencyKeys.items).toEqual([]);
    expect(await carts.findByUserId(USER)).not.toBeNull();
  };

  const freshCart = () =>
    new InMemoryCartRepository([
      makeCart({ lines: makeCartLines([["product-2", 1], ["product-1", 2]]) }, USER),
    ]);

  beforeEach(() => {
    // Carrinho: 1× product-2 (15990) e 2× product-1 (4990), fora da ordem de product_id.
    carts = freshCart();
    products = new InMemoryProductRepository([
      makeProduct({}, "product-1"),
      makeProduct(
        { name: productName("Calça Jeans"), sku: sku("CAL-001"), price: money(15990) },
        "product-2",
      ),
    ]);
    orders = new InMemoryOrderRepository();
    outbox = new InMemoryOutboxRepository();
    stock = new InMemoryStockRepository([
      makeStockItem({}, "product-1"),
      makeStockItem({ onHand: stockLevel(1) }, "product-2"), // a última unidade
    ]);
    idempotencyKeys = new InMemoryIdempotencyRepository();
    metrics = new SpyOrderMetrics();
  });

  it("cria o pedido pendente com o preço copiado, reserva o estoque, grava o evento e esvazia o carrinho", async () => {
    const { order, replayed } = expectRight(await place());

    expect(replayed).toBe(false);
    expect(order.status).toBe(OrderStatusEnum.Pending);
    expect(order.userId).toBe(USER);
    expect(order.cardLast4.value).toBe("0001");
    expect(order.placedAt).toEqual(NOW);
    expect(order.total.cents).toBe(2 * 4990 + 15990);
    expect(order.items.map((i) => [i.sku.value, i.unitPrice.cents, i.quantity.value])).toEqual([
      ["CAL-001", 15990, 1],
      ["CAM-001", 4990, 2],
    ]);

    expect(orders.items.map((o) => o.id)).toEqual([order.id]);
    expect(orders.history).toEqual([
      { orderId: order.id, status: OrderStatusEnum.Pending, reason: null, occurredAt: NOW },
    ]);
    expect(stock.items.map((s) => [s.productId, s.reserved.value])).toEqual([
      ["product-1", 2],
      ["product-2", 1],
    ]);
    expect(stock.movements).toHaveLength(2);
    expect(outbox.items).toMatchObject([
      { aggregateType: "order", aggregateId: order.id, type: "order.created" },
    ]);
    expect(await carts.findByUserId(USER)).toBeNull();
    expect(uow).toMatchObject({ commits: 1, rollbacks: 0 });
  });

  it("trava os saldos antes de reservar (lock pessimista), em ordem de product_id", async () => {
    expectRight(await place());

    expect(stock.locks).toEqual(["product-1", "product-2"]);
  });

  it("cartão com formato inválido → InvalidValueError, sem ler o carrinho", async () => {
    const error = expectLeft(await place({ cardLast4: "12" }));

    expect(error).toBeInstanceOf(InvalidValueError);
    expect(error).toMatchObject({ field: "CardLast4" });
    await expectNothingChanged();
  });

  it("sem carrinho → EmptyCartError", async () => {
    await carts.delete(USER);

    expect(expectLeft(await place())).toBeInstanceOf(EmptyCartError);
    expect(orders.items).toEqual([]);
  });

  it("produto que saiu do catálogo → ProductUnavailableError", async () => {
    products = new InMemoryProductRepository([
      makeProduct({ active: false }, "product-1"),
      makeProduct({ sku: sku("CAL-001") }, "product-2"),
    ]);

    expect(expectLeft(await place())).toBeInstanceOf(ProductUnavailableError);
    await expectNothingChanged();
  });

  it("produto inexistente → ProductNotFoundError", async () => {
    products = new InMemoryProductRepository([makeProduct({}, "product-1")]);

    expect(expectLeft(await place())).toBeInstanceOf(ProductNotFoundError);
    await expectNothingChanged();
  });

  it("estoque insuficiente num item → nada é gravado nem reservado (nem a chave)", async () => {
    stock = new InMemoryStockRepository([
      makeStockItem({}, "product-1"),
      makeStockItem({ onHand: stockLevel(0) }, "product-2"),
    ]);

    const error = expectLeft(await place({ idempotencyKey: KEY }));

    expect(error).toBeInstanceOf(InsufficientStockError);
    expect(error).toMatchObject({ productId: "product-2", requested: 1, available: 0 });
    await expectNothingChanged();
    expect(stock.items.every((s) => s.reserved.value === 0)).toBe(true);
    expect(uow).toMatchObject({ commits: 0, rollbacks: 1 });
  });

  it("conflito de version (escrita sem lock): devolve o erro sem tentar de novo, sem gravar", async () => {
    stock = new ConflictingStockRepository(stock.items);

    expect(expectLeft(await place())).toBeInstanceOf(StockVersionConflictError);
    await expectNothingChanged();
    expect(uow).toMatchObject({ commits: 0, rollbacks: 1 });
  });

  it("métrica: o pedido novo conta como PENDING; uma falha não conta", async () => {
    expectRight(await place());
    await carts.delete(USER);
    expectLeft(await place());

    expect(metrics.changes).toEqual([
      { status: OrderStatusEnum.Pending, placedAt: NOW, occurredAt: NOW },
    ]);
  });

  describe("Idempotency-Key", () => {
    it("registra a chave na transação do pedido, apontando para ele", async () => {
      const { order } = expectRight(await place({ idempotencyKey: KEY }));

      expect(idempotencyKeys.items).toEqual([
        {
          userId: USER,
          scope: PLACE_ORDER_SCOPE,
          key: KEY,
          fingerprint: "cardLast4=0001",
          resourceId: order.id,
          createdAt: NOW,
        },
      ]);
    });

    it("repetir com a mesma chave devolve o mesmo pedido, sem criar outro (o carrinho já foi apagado)", async () => {
      const first = expectRight(await place({ idempotencyKey: KEY }));

      const again = expectRight(await place({ idempotencyKey: KEY }));

      expect(again).toMatchObject({ replayed: true });
      expect(metrics.changes).toHaveLength(1); // a repetição não é outro pedido
      expect(again.order.id).toBe(first.order.id);
      expect(orders.items).toHaveLength(1);
      expect(outbox.items).toHaveLength(1);
      expect(stock.items.map((s) => s.reserved.value)).toEqual([2, 1]);
    });

    it("a repetição vale mesmo com um carrinho novo: a chave identifica a tentativa de checkout", async () => {
      const first = expectRight(await place({ idempotencyKey: KEY }));
      carts = freshCart();

      expect(expectRight(await place({ idempotencyKey: KEY })).order.id).toBe(first.order.id);
      expect(orders.items).toHaveLength(1);
    });

    it("mesma chave com outro cartão → IdempotencyKeyReusedError, sem criar pedido", async () => {
      expectRight(await place({ idempotencyKey: KEY }));
      carts = freshCart();

      expect(expectLeft(await place({ idempotencyKey: KEY, cardLast4: "0002" }))).toBeInstanceOf(
        IdempotencyKeyReusedError,
      );
      expect(orders.items).toHaveLength(1);
    });

    it("a chave é por usuário: outro usuário com a mesma chave faz o próprio pedido", async () => {
      expectRight(await place({ idempotencyKey: KEY }));
      carts = new InMemoryCartRepository([makeCart({ lines: makeCartLines([["product-1", 1]]) }, "user-2")]);

      const other = expectRight(
        await makeSut().execute({ userId: "user-2", cardLast4: "0001", idempotencyKey: KEY }),
      );

      expect(other.replayed).toBe(false);
      expect(orders.items).toHaveLength(2);
    });

    it("corrida: a outra requisição com a mesma chave commitou primeiro → devolve o pedido dela", async () => {
      const winner = makeOrder({ userId: USER, cardLast4: cardLast4("0001") }, "winner-order");
      orders = new InMemoryOrderRepository([winner]);
      const racing = new RacingIdempotencyRepository({
        userId: USER,
        scope: PLACE_ORDER_SCOPE,
        key: KEY,
        fingerprint: "cardLast4=0001",
        resourceId: winner.id,
        createdAt: NOW,
      });
      idempotencyKeys = racing;

      const result = expectRight(await place({ idempotencyKey: KEY }));

      expect(result).toMatchObject({ replayed: true });
      expect(result.order.id).toBe(racing.winnerOrderId);
      expect(orders.items.map((o) => o.id)).toEqual(["winner-order"]); // não criou outro
      expect(stock.movements).toEqual([]); // nem reservou
      expect(stock.locks).toEqual([]); // saiu antes de travar o estoque
    });
  });
});
