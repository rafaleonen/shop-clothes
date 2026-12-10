import { beforeEach, describe, expect, it } from "vitest";
import { left, type Either } from "@/core/either";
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
import { makeProduct } from "@test/factories/make-product";
import { makeStockItem } from "@test/factories/make-stock-item";
import { FixedClock } from "@test/fakes/fixed-clock";
import { InMemoryUnitOfWork } from "@test/fakes/in-memory-unit-of-work";
import { SequentialIdGenerator } from "@test/fakes/sequential-id-generator";
import { expectLeft, expectRight } from "@test/helpers/either";
import { money, productName, sku, stockLevel } from "@test/helpers/value-objects";
import { InMemoryCartRepository } from "@test/repositories/in-memory-cart.repository";
import { InMemoryOrderRepository } from "@test/repositories/in-memory-order.repository";
import { InMemoryOutboxRepository } from "@test/repositories/in-memory-outbox.repository";
import { InMemoryProductRepository } from "@test/repositories/in-memory-product.repository";
import { InMemoryStockRepository } from "@test/repositories/in-memory-stock.repository";
import { MAX_PLACE_ORDER_ATTEMPTS, PlaceOrder } from "./place-order.use-case";

const NOW = new Date("2026-01-01T10:00:00Z");
const USER = "user-1";

/** Simula outros checkouts alterando o saldo: os primeiros `conflicts` updates falham. */
class ConflictingStockRepository extends InMemoryStockRepository {
  constructor(
    stockItems: StockItem[],
    private conflicts: number,
  ) {
    super(stockItems);
  }

  override update(stockItem: StockItem): Promise<Either<StockUpdateError, void>> {
    if (this.conflicts > 0) {
      this.conflicts--;
      stockItem.pullMovements(); // como o real: os pendentes são consumidos
      return Promise.resolve(
        left(new StockVersionConflictError(stockItem.productId, stockItem.version)),
      );
    }
    return super.update(stockItem);
  }
}

describe("PlaceOrder", () => {
  let carts: InMemoryCartRepository;
  let products: InMemoryProductRepository;
  let orders: InMemoryOrderRepository;
  let outbox: InMemoryOutboxRepository;
  let stock: InMemoryStockRepository;
  let uow: InMemoryUnitOfWork;

  const makeSut = (stockRepository: InMemoryStockRepository = stock) => {
    uow = new InMemoryUnitOfWork({ products, orders, outbox, stock: stockRepository });
    return new PlaceOrder(
      carts,
      products,
      uow,
      new OrderPricingService(),
      new StockAllocationService(),
      new SequentialIdGenerator(),
      new FixedClock(NOW),
    );
  };

  const place = (cardLast4 = "0001") => makeSut().execute({ userId: USER, cardLast4 });

  /** Nada foi gravado e o carrinho continua lá. */
  const expectNothingChanged = async () => {
    expect(orders.items).toEqual([]);
    expect(outbox.items).toEqual([]);
    expect(stock.movements).toEqual([]);
    expect(await carts.findByUserId(USER)).not.toBeNull();
  };

  beforeEach(() => {
    // Carrinho: 2× product-1 (4990) e 1× product-2 (15990).
    carts = new InMemoryCartRepository([
      makeCart({ lines: makeCartLines([["product-1", 2], ["product-2", 1]]) }, USER),
    ]);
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
  });

  it("cria o pedido pendente com o preço copiado, reserva o estoque, grava o evento e esvazia o carrinho", async () => {
    const order = expectRight(await place());

    expect(order.status).toBe(OrderStatusEnum.Pending);
    expect(order.userId).toBe(USER);
    expect(order.cardLast4.value).toBe("0001");
    expect(order.placedAt).toEqual(NOW);
    expect(order.total.cents).toBe(2 * 4990 + 15990);
    expect(order.items.map((i) => [i.sku.value, i.unitPrice.cents, i.quantity.value])).toEqual([
      ["CAM-001", 4990, 2],
      ["CAL-001", 15990, 1],
    ]);

    expect(orders.items.map((o) => o.id)).toEqual([order.id]);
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

  it("o preço mudar depois não altera o pedido (snapshot)", async () => {
    const order = expectRight(await place());

    expect((await orders.findById(order.id))?.items[0]?.unitPrice.cents).toBe(4990);
  });

  it("cartão com formato inválido → InvalidValueError, sem ler o carrinho", async () => {
    const error = expectLeft(await place("12"));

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

  it("estoque insuficiente num item → nada é gravado nem reservado", async () => {
    stock = new InMemoryStockRepository([
      makeStockItem({}, "product-1"),
      makeStockItem({ onHand: stockLevel(0) }, "product-2"),
    ]);

    const error = expectLeft(await place());

    expect(error).toBeInstanceOf(InsufficientStockError);
    expect(error).toMatchObject({ productId: "product-2", requested: 1, available: 0 });
    await expectNothingChanged();
    expect(stock.items.every((s) => s.reserved.value === 0)).toBe(true);
    expect(uow).toMatchObject({ commits: 0, rollbacks: 1 });
  });

  it("conflito de versão no estoque: tenta de novo e conclui", async () => {
    const conflicting = new ConflictingStockRepository(stock.items, 1);
    stock = conflicting;

    const order = expectRight(await makeSut(conflicting).execute({ userId: USER, cardLast4: "0001" }));

    expect(orders.items.map((o) => o.id)).toEqual([order.id]);
    expect(outbox.items).toHaveLength(1);
    expect(conflicting.items.map((s) => s.reserved.value)).toEqual([2, 1]);
    expect(uow).toMatchObject({ commits: 1, rollbacks: 1 });
  });

  it(`conflito em todas as ${MAX_PLACE_ORDER_ATTEMPTS} tentativas → StockVersionConflictError, sem gravar`, async () => {
    const conflicting = new ConflictingStockRepository(stock.items, MAX_PLACE_ORDER_ATTEMPTS);
    stock = conflicting;

    const error = expectLeft(
      await makeSut(conflicting).execute({ userId: USER, cardLast4: "0001" }),
    );

    expect(error).toBeInstanceOf(StockVersionConflictError);
    await expectNothingChanged();
    expect(uow).toMatchObject({ commits: 0, rollbacks: MAX_PLACE_ORDER_ATTEMPTS });
  });
});
