import { describe, expect, it } from "vitest";
import { OrderStatusEnum } from "@/domain/enums/order.enums";
import { makeOrder } from "@test/factories/make-order";
import { makeUser } from "@test/factories/make-user";
import { email, personName } from "@test/helpers/value-objects";
import { InMemoryOrderRepository } from "@test/repositories/in-memory-order.repository";
import { InMemoryUserRepository } from "@test/repositories/in-memory-user.repository";
import { LoadOrders } from "./load-orders.use-case";

const at = (iso: string) => new Date(iso);

describe("LoadOrders", () => {
  const users = new InMemoryUserRepository([
    makeUser({ name: personName("Ana Souza"), email: email("ana@example.com") }, "ana"),
    makeUser({ name: personName("Bruno Lima"), email: email("bruno@example.com") }, "bruno"),
  ]);
  // Números na ordem do construtor: antigo = 1, recente = 2, do-bruno = 3.
  const orders = new InMemoryOrderRepository(
    [
      makeOrder({ userId: "ana", placedAt: at("2026-01-01T10:00:00Z") }, "antigo"),
      makeOrder(
        { userId: "ana", placedAt: at("2026-01-03T10:00:00Z"), status: OrderStatusEnum.Paid },
        "recente",
      ),
      makeOrder({ userId: "bruno", placedAt: at("2026-01-02T10:00:00Z") }, "do-bruno"),
    ],
    users,
  );
  const sut = new LoadOrders(orders);
  const ids = async (input?: Parameters<LoadOrders["execute"]>[0]) =>
    (await sut.execute(input)).items.map(({ order }) => order.id);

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

  it("cada pedido vem com o número e o cliente (LEFT JOIN)", async () => {
    const page = await sut.execute();

    expect(page.items.map(({ order, number }) => [order.id, number])).toEqual([
      ["recente", 2],
      ["do-bruno", 3],
      ["antigo", 1],
    ]);
    expect(page.items[1]?.user).toEqual({ id: "bruno", name: "Bruno Lima", email: "bruno@example.com" });
  });

  it.each([
    ["número", "3", ["do-bruno"]],
    ["número com #", "#1", ["antigo"]],
    ["nome do cliente", "ana", ["recente", "antigo"]],
    ["prefixo do sobrenome", "lim", ["do-bruno"]],
    ["sem resultado", "carla", []],
    ["vazio ou só espaços: não filtra", "   ", ["recente", "do-bruno", "antigo"]],
  ])("search por %s (%j)", async (_, search, expected) => {
    expect(await ids({ search })).toEqual(expected);
  });

  it("search combina com usuário e status", async () => {
    expect(await ids({ userId: "ana", search: "bruno" })).toEqual([]);
    expect(await ids({ status: OrderStatusEnum.Pending, search: "ana" })).toEqual(["antigo"]);
  });

  it("cliente que não está no repositório de usuários → user: null", async () => {
    const lonely = new LoadOrders(new InMemoryOrderRepository([makeOrder({ userId: "x" }, "o1")]));

    expect((await lonely.execute()).items[0]?.user).toBeNull();
  });

  it("usuário sem pedidos → página vazia", async () => {
    expect(await ids({ userId: "carla" })).toEqual([]);
  });

  it("padrão: até 10 por página; cabendo tudo, sem próxima página", async () => {
    expect(await sut.execute()).toMatchObject({ nextCursor: null });
  });

  it("segue o cursor: a próxima página começa depois do último da anterior", async () => {
    const first = await sut.execute({ pageSize: 2 });
    expect(first.items.map(({ order }) => order.id)).toEqual(["recente", "do-bruno"]);
    expect(first.nextCursor).toEqual({ placedAt: at("2026-01-02T10:00:00Z"), id: "do-bruno" });

    const second = await sut.execute({ cursor: first.nextCursor!, pageSize: 2 });
    expect(second).toMatchObject({ nextCursor: null });
    expect(second.items.map(({ order }) => order.id)).toEqual(["antigo"]);
  });
});
