import { beforeEach, describe, expect, it } from "vitest";
import { LoadOrderById } from "@/application/use-cases/order/load-order-by-id.use-case";
import { LoadOrderStatusHistory } from "@/application/use-cases/order/load-order-status-history.use-case";
import { LoadOrders } from "@/application/use-cases/order/load-orders.use-case";
import { PlaceOrder } from "@/application/use-cases/order/place-order.use-case";
import { ShipOrder } from "@/application/use-cases/order/ship-order.use-case";
import { OrderStatusEnum } from "@/domain/enums/order.enums";
import { OrderPricingService } from "@/domain/services/order-pricing.service";
import { StockAllocationService } from "@/domain/services/stock-allocation.service";
import { makeCart } from "@test/factories/make-cart";
import { makeOrder } from "@test/factories/make-order";
import { makeProduct } from "@test/factories/make-product";
import { makeStockItem } from "@test/factories/make-stock-item";
import { makeUser } from "@test/factories/make-user";
import { email, personName } from "@test/helpers/value-objects";
import { InMemoryUserRepository } from "@test/repositories/in-memory-user.repository";
import { FixedClock } from "@test/fakes/fixed-clock";
import { InMemoryUnitOfWork } from "@test/fakes/in-memory-unit-of-work";
import { ReplySpy } from "@test/fakes/reply-spy";
import { SequentialIdGenerator } from "@test/fakes/sequential-id-generator";
import { SpyLogger } from "@test/fakes/spy-logger";
import { InMemoryCartRepository } from "@test/repositories/in-memory-cart.repository";
import { InMemoryIdempotencyRepository } from "@test/repositories/in-memory-idempotency.repository";
import { InMemoryOrderRepository } from "@test/repositories/in-memory-order.repository";
import { InMemoryOrderStatusHistoryReader } from "@test/repositories/in-memory-order-status-history.reader";
import { InMemoryProductRepository } from "@test/repositories/in-memory-product.repository";
import { InMemoryStockRepository } from "@test/repositories/in-memory-stock.repository";
import { decodeCursor } from "@/presentation/pagination/cursor";
import { OrderController } from "./order.controller";

const NOW = new Date("2026-01-01T10:00:00Z");
const FIRST_PAGE = { pageSize: 10 };

describe("OrderController", () => {
  let spy: ReplySpy;
  let sut: OrderController;

  beforeEach(() => {
    const products = new InMemoryProductRepository([makeProduct({}, "product-1")]);
    const users = new InMemoryUserRepository([
      makeUser({ name: personName("Ana Souza"), email: email("ana@example.com") }, "ana"),
    ]);
    // order-ana = nº 1, order-bruno = nº 2; o bruno não está nos usuários (user: null).
    const orders = new InMemoryOrderRepository(
      [
        makeOrder({ userId: "ana", status: OrderStatusEnum.Paid }, "order-ana"),
        makeOrder({ userId: "bruno" }, "order-bruno"),
      ],
      users,
    );
    const idempotencyKeys = new InMemoryIdempotencyRepository();
    const uow = new InMemoryUnitOfWork({
      products,
      orders,
      idempotencyKeys,
      stock: new InMemoryStockRepository([makeStockItem({}, "product-1")]),
    });
    spy = new ReplySpy();
    sut = new OrderController({
      place: new PlaceOrder({
        carts: new InMemoryCartRepository([makeCart({}, "ana")]), // 2× product-1
        products,
        orders,
        idempotencyKeys,
        unitOfWork: uow,
        pricing: new OrderPricingService(),
        allocation: new StockAllocationService(),
        idGenerator: new SequentialIdGenerator(),
        clock: new FixedClock(NOW),
      }),
      list: new LoadOrders(orders),
      findById: new LoadOrderById(orders),
      history: new LoadOrderStatusHistory(orders, new InMemoryOrderStatusHistoryReader(orders)),
      ship: new ShipOrder({ unitOfWork: uow, clock: new FixedClock(NOW), logger: new SpyLogger() }, orders),
    });
  });

  it("ship: o pedido pago vira SHIPPED, apresentado", async () => {
    expect(await sut.ship({ id: "order-ana" }, spy.reply)).toMatchObject({
      id: "order-ana",
      status: "SHIPPED",
      shippedAt: NOW.toISOString(),
    });
  });

  it("ship de um pedido não pago → 409 (invalid_order_transition); inexistente → 404", async () => {
    await sut.ship({ id: "order-bruno" }, spy.reply);
    expect(spy.statusCode).toBe(409);
    expect(spy.body).toMatchObject({ code: "invalid_order_transition" });

    const other = new ReplySpy();
    await sut.ship({ id: "nope" }, other.reply);
    expect(other.statusCode).toBe(404);
  });

  it("place: 201 com o pedido apresentado (centavos, datas ISO, sem version)", async () => {
    await sut.place("ana", { cardLast4: "0001" }, {}, spy.reply);

    expect(spy.statusCode).toBe(201);
    expect(spy.body).toMatchObject({
      userId: "ana",
      status: "PENDING",
      totalCents: 9980,
      cardLast4: "0001",
      placedAt: NOW.toISOString(),
      paidAt: null,
      items: [{ productId: "product-1", sku: "CAM-001", unitPriceCents: 4990, quantity: 2, subtotalCents: 9980 }],
    });
    expect(spy.body).not.toHaveProperty("version");
  });

  it("place repetido com a mesma Idempotency-Key: 201 com o mesmo pedido e o header idempotent-replayed", async () => {
    const headers = { "idempotency-key": "k-1" };
    await sut.place("ana", { cardLast4: "0001" }, headers, spy.reply);
    const first = spy.body as { id: string };
    expect(spy.headers).not.toHaveProperty("idempotent-replayed");

    const again = new ReplySpy();
    await sut.place("ana", { cardLast4: "0001" }, headers, again.reply);

    expect(again.statusCode).toBe(201);
    expect(again.body).toMatchObject({ id: first.id });
    expect(again.headers).toMatchObject({ "idempotent-replayed": "true" });
  });

  it("place sem carrinho → 422 (empty_cart)", async () => {
    await sut.place("bruno", { cardLast4: "0001" }, {}, spy.reply);

    expect(spy.statusCode).toBe(422);
    expect(spy.body).toMatchObject({ code: "empty_cart" });
  });

  it("listMine: só os do usuário, com o filtro de status", async () => {
    expect((await sut.listMine("ana", FIRST_PAGE)).items.map((o) => o.id)).toEqual(["order-ana"]);
    expect(await sut.listMine("ana", { ...FIRST_PAGE, status: OrderStatusEnum.Pending })).toEqual({
      items: [],
      pageSize: 10,
      nextCursor: null,
    });
  });

  it("list: cada item com o número e o cliente; search por número ou nome", async () => {
    const page = await sut.list({ ...FIRST_PAGE, search: "ana" });

    expect(page.items).toHaveLength(1);
    expect(page.items[0]).toMatchObject({
      id: "order-ana",
      number: 1,
      user: { id: "ana", name: "Ana Souza", email: "ana@example.com" },
    });
    expect((await sut.list({ ...FIRST_PAGE, search: "#2" })).items).toMatchObject([
      { id: "order-bruno", number: 2, user: null },
    ]);
  });

  it("listMine: search só dentro dos pedidos do usuário", async () => {
    expect((await sut.listMine("ana", { ...FIRST_PAGE, search: "1" })).items.map((o) => o.id)).toEqual([
      "order-ana",
    ]);
    expect((await sut.listMine("ana", { ...FIRST_PAGE, search: "2" })).items).toEqual([]);
  });

  it("findMine de outro usuário → 404", async () => {
    await sut.findMine("ana", { id: "order-bruno" }, spy.reply);

    expect(spy.statusCode).toBe(404);
    expect(spy.body).toMatchObject({ code: "order_not_found" });
  });

  it("o nextCursor sai opaco e volta decodificado como chave", async () => {
    const first = await sut.list({ pageSize: 1 });
    expect(typeof first.nextCursor).toBe("string");

    const key = decodeCursor(first.nextCursor ?? "") as { placedAt: string; id: string };
    const second = await sut.list({
      pageSize: 1,
      cursor: { placedAt: new Date(key.placedAt), id: key.id },
    });
    expect([...first.items, ...second.items].map((o) => o.id).sort()).toEqual([
      "order-ana",
      "order-bruno",
    ]);
    expect(second.nextCursor).toBeNull();
  });

  it("list e findById (painel): qualquer usuário", async () => {
    expect((await sut.list(FIRST_PAGE)).items.map((o) => o.id).sort()).toEqual([
      "order-ana",
      "order-bruno",
    ]);
    expect((await sut.list({ ...FIRST_PAGE, userId: "bruno" })).items.map((o) => o.id)).toEqual([
      "order-bruno",
    ]);
    expect(await sut.findById({ id: "order-bruno" }, spy.reply)).toMatchObject({ userId: "bruno" });
  });

  it("findMyHistory: a linha do tempo do pedido, com datas ISO e sem o id da tabela", async () => {
    await sut.place("ana", { cardLast4: "0001" }, {}, spy.reply);
    const { id } = spy.body as { id: string };

    expect(await sut.findMyHistory("ana", { id }, new ReplySpy().reply)).toEqual([
      { status: "PENDING", reason: null, occurredAt: NOW.toISOString() },
    ]);
  });

  it("findMyHistory de outro usuário → 404; findHistory (painel) devolve", async () => {
    await sut.place("ana", { cardLast4: "0001" }, {}, spy.reply);
    const { id } = spy.body as { id: string };

    const notFound = new ReplySpy();
    await sut.findMyHistory("bruno", { id }, notFound.reply);
    expect(notFound.statusCode).toBe(404);
    expect(await sut.findHistory({ id }, new ReplySpy().reply)).toHaveLength(1);
  });
});
