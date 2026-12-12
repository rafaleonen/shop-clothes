import { beforeEach, describe, expect, it } from "vitest";
import { InMemoryBestSellersRanking } from "@test/fakes/in-memory-best-sellers-ranking";
import { SpyLogger } from "@test/fakes/spy-logger";
import {
  RecordBestSellersOnOrderPaid,
  type RecordBestSellersOnOrderPaidInput,
} from "./record-best-sellers-on-order-paid.use-case";

const PAID_AT = new Date("2026-12-08T15:00:00Z");

const input = (
  override: Partial<RecordBestSellersOnOrderPaidInput> = {},
): RecordBestSellersOnOrderPaidInput => ({
  eventId: "event-1",
  orderId: "order-1",
  paidAt: PAID_AT,
  items: [
    { productId: "p1", quantity: 2 },
    { productId: "p2", quantity: 1 },
  ],
  ...override,
});

describe("RecordBestSellersOnOrderPaid", () => {
  let ranking: InMemoryBestSellersRanking;
  let logger: SpyLogger;
  let sut: RecordBestSellersOnOrderPaid;

  beforeEach(() => {
    ranking = new InMemoryBestSellersRanking();
    logger = new SpyLogger();
    sut = new RecordBestSellersOnOrderPaid(ranking, logger);
  });

  it("registra a venda com o eventId, a data do pagamento e os itens", async () => {
    await sut.execute(input());

    expect(ranking.sales).toEqual([
      {
        eventId: "event-1",
        soldAt: PAID_AT,
        items: [
          { productId: "p1", quantity: 2 },
          { productId: "p2", quantity: 1 },
        ],
      },
    ]);
    expect(logger.entries).toEqual([]);
  });

  it("evento repetido não conta duas vezes e é logado como duplicata", async () => {
    await sut.execute(input());
    await sut.execute(input());

    expect(ranking.sales).toHaveLength(1);
    expect(await ranking.top(10, PAID_AT)).toEqual([
      { productId: "p1", unitsSold: 2 },
      { productId: "p2", unitsSold: 1 },
    ]);
    expect(logger.entries).toEqual([
      {
        level: "debug",
        message: "best_sellers.duplicate_ignored",
        ctx: { eventId: "event-1", orderId: "order-1" },
      },
    ]);
  });

  it("eventos diferentes somam no ranking", async () => {
    await sut.execute(input());
    await sut.execute(
      input({
        eventId: "event-2",
        orderId: "order-2",
        items: [{ productId: "p2", quantity: 5 }],
      }),
    );

    expect(await ranking.top(10, PAID_AT)).toEqual([
      { productId: "p2", unitsSold: 6 },
      { productId: "p1", unitsSold: 2 },
    ]);
  });
});
