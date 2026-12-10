import { describe, expect, it } from "vitest";
import { OrderStatusEnum } from "@/domain/enums/order.enums";
import { makeOrder } from "@test/factories/make-order";
import { InMemoryOrderRepository } from "@test/repositories/in-memory-order.repository";
import { LoadOrders } from "./load-orders.use-case";

const at = (iso: string) => new Date(iso);

describe("LoadOrders", () => {
  const orders = new InMemoryOrderRepository([
    makeOrder({ userId: "ana", placedAt: at("2026-01-01T10:00:00Z") }, "antigo"),
    makeOrder(
      { userId: "ana", placedAt: at("2026-01-03T10:00:00Z"), status: OrderStatusEnum.Paid },
      "recente",
    ),
    makeOrder({ userId: "bruno", placedAt: at("2026-01-02T10:00:00Z") }, "do-bruno"),
  ]);
  const sut = new LoadOrders(orders);
  const ids = async (input?: Parameters<LoadOrders["execute"]>[0]) =>
    (await sut.execute(input)).items.map((o) => o.id);

  it("sem filtro: todos, do mais recente para o mais antigo", async () => {
    expect(await ids()).toEqual(["recente", "do-bruno", "antigo"]);
  });

  it("só os do usuário", async () => {
    expect(await ids({ userId: "ana" })).toEqual(["recente", "antigo"]);
  });

  it("por status, combinável com o usuário", async () => {
    expect(await ids({ status: OrderStatusEnum.Pending })).toEqual(["do-bruno", "antigo"]);
    expect(await ids({ userId: "ana", status: OrderStatusEnum.Pending })).toEqual(["antigo"]);
  });

  it("usuário sem pedidos → página vazia", async () => {
    expect(await ids({ userId: "carla" })).toEqual([]);
  });

  it("padrão: até 10 por página; cabendo tudo, sem próxima página", async () => {
    expect(await sut.execute()).toMatchObject({ nextCursor: null });
  });

  it("segue o cursor: a próxima página começa depois do último da anterior", async () => {
    const first = await sut.execute({ pageSize: 2 });
    expect(first.items.map((o) => o.id)).toEqual(["recente", "do-bruno"]);
    expect(first.nextCursor).toEqual({ placedAt: at("2026-01-02T10:00:00Z"), id: "do-bruno" });

    const second = await sut.execute({ cursor: first.nextCursor!, pageSize: 2 });
    expect(second).toMatchObject({ nextCursor: null });
    expect(second.items.map((o) => o.id)).toEqual(["antigo"]);
  });
});
