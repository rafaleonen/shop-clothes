import { beforeEach, describe, expect, it } from "vitest";
import { RecordBestSellersOnOrderPaid } from "@/application/use-cases/best-sellers/record-best-sellers-on-order-paid.use-case";
import { InMemoryBestSellersRanking } from "@test/fakes/in-memory-best-sellers-ranking";
import { SpyLogger } from "@test/fakes/spy-logger";
import { InvalidMessageError, type IncomingMessage } from "../incoming-message";
import { OrderPaidBestSellersConsumer } from "./order-paid-best-sellers.consumer";

const message = (body: unknown): IncomingMessage => ({
  messageId: "event-1",
  routingKey: "order.paid",
  aggregateId: "order-1",
  body,
  headers: {},
});

const validBody = {
  userId: "user-1",
  paymentReference: "pay-1",
  paidAt: "2026-12-08T15:00:00.000Z",
  items: [{ productId: "p1", quantity: 2 }],
};

describe("OrderPaidBestSellersConsumer", () => {
  let ranking: InMemoryBestSellersRanking;
  let sut: OrderPaidBestSellersConsumer;

  beforeEach(() => {
    ranking = new InMemoryBestSellersRanking();
    sut = new OrderPaidBestSellersConsumer(
      new RecordBestSellersOnOrderPaid(ranking, new SpyLogger()),
    );
  });

  it("traduz a mensagem para o caso de uso (messageId vira eventId, paidAt vira Date)", async () => {
    await sut.handle(message(validBody));

    expect(ranking.sales).toEqual([
      {
        eventId: "event-1",
        soldAt: new Date("2026-12-08T15:00:00.000Z"),
        items: [{ productId: "p1", quantity: 2 }],
      },
    ]);
  });

  it.each([
    ["sem itens", { ...validBody, items: [] }],
    [
      "quantidade zero",
      { ...validBody, items: [{ productId: "p1", quantity: 0 }] },
    ],
    ["paidAt que não é data", { ...validBody, paidAt: "ontem" }],
    ["payload antigo, sem items", { ...validBody, items: undefined }],
    ["corpo que não é objeto", "order.paid"],
  ])("rejeita mensagem inválida (%s) sem tocar no ranking", async (_, body) => {
    await expect(sut.handle(message(body))).rejects.toBeInstanceOf(
      InvalidMessageError,
    );
    expect(ranking.sales).toEqual([]);
  });
});
