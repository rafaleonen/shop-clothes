import { beforeEach, describe, expect, it } from "vitest";
import { OrderPaymentFailed } from "@/domain/events/order.events";
import { FakeEventPublisher } from "@test/fakes/fake-event-publisher";
import { FixedClock } from "@test/fakes/fixed-clock";
import { InMemoryUnitOfWork } from "@test/fakes/in-memory-unit-of-work";
import { SpyLogger } from "@test/fakes/spy-logger";
import { InMemoryOutboxRepository } from "@test/repositories/in-memory-outbox.repository";
import { PublishOutboxBatch } from "./publish-outbox-batch.use-case";

const NOW = new Date("2026-12-08T16:00:00Z");

const event = (orderId: string, minute: number) => {
  const at = new Date(`2026-12-08T15:${String(minute).padStart(2, "0")}:00Z`);
  return new OrderPaymentFailed(orderId, at, {
    failedAt: at.toISOString(),
    reason: "Recusado (sem saldo)",
  });
};

describe("PublishOutboxBatch", () => {
  let outbox: InMemoryOutboxRepository;
  let publisher: FakeEventPublisher;
  let logger: SpyLogger;
  let uow: InMemoryUnitOfWork;
  let sut: PublishOutboxBatch;

  beforeEach(() => {
    outbox = new InMemoryOutboxRepository();
    publisher = new FakeEventPublisher();
    logger = new SpyLogger();
    uow = new InMemoryUnitOfWork({ outbox });
    sut = new PublishOutboxBatch(uow, publisher, new FixedClock(NOW), logger);
  });

  it("publica as pendentes da mais antiga para a mais nova e marca como publicadas", async () => {
    const newer = event("order-2", 30);
    const older = event("order-1", 10);
    await outbox.add("order", [newer, older], { traceparent: "00-abc-def-01" });

    const result = await sut.execute(10);

    expect(result).toEqual({ claimed: 2, published: 2, failed: false });
    expect(publisher.published).toEqual([
      {
        messageId: older.eventId,
        routingKey: "order.payment_failed",
        aggregateId: "order-1",
        occurredAt: older.occurredAt,
        payload: older.payload,
        headers: { traceparent: "00-abc-def-01" },
      },
      expect.objectContaining({ messageId: newer.eventId }),
    ]);
    expect(outbox.items.map((m) => m.publishedAt)).toEqual([NOW, NOW]);
    expect(uow.commits).toBe(1);
  });

  it("respeita o tamanho do lote: o resto fica pendente", async () => {
    await outbox.add("order", [event("o1", 1), event("o2", 2), event("o3", 3)]);

    const result = await sut.execute(2);

    expect(result).toEqual({ claimed: 2, published: 2, failed: false });
    expect(outbox.items.filter((m) => m.publishedAt === null)).toHaveLength(1);
  });

  it("já publicadas não são publicadas de novo", async () => {
    await outbox.add("order", [event("o1", 1)]);
    await sut.execute(10);

    const result = await sut.execute(10);

    expect(result).toEqual({ claimed: 0, published: 0, failed: false });
    expect(publisher.published).toHaveLength(1);
  });

  it("falha na publicação: para o lote, marca só as anteriores e mantém a ordem para o próximo", async () => {
    const first = event("o1", 1);
    const second = event("o2", 2);
    const third = event("o3", 3);
    await outbox.add("order", [first, second, third]);
    publisher.failWhen = (m) => m.messageId === second.eventId;

    const result = await sut.execute(10);

    expect(result).toEqual({ claimed: 3, published: 1, failed: true });
    expect(publisher.published.map((m) => m.messageId)).toEqual([
      first.eventId,
    ]);
    expect(
      outbox.items.filter((m) => m.publishedAt === null).map((m) => m.id),
    ).toEqual([second.eventId, third.eventId]);
    expect(uow.commits).toBe(1); // o que foi confirmado continua marcado
    expect(logger.entries).toContainEqual({
      level: "warn",
      message: "outbox.publish_failed",
      ctx: {
        messageId: second.eventId,
        type: "order.payment_failed",
        pending: 2,
        err: expect.any(Error) as unknown,
      },
    });

    publisher.failWhen = () => false;
    await sut.execute(10);
    expect(publisher.published.map((m) => m.messageId)).toEqual([
      first.eventId,
      second.eventId,
      third.eventId,
    ]);
  });
});
