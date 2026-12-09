import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { OutboxMessage } from "@/application/ports/outbox";
import { PublishOutboxBatch } from "@/application/use-cases/outbox/publish-outbox-batch.use-case";
import { OrderPaymentFailed } from "@/domain/events/order.events";
import { FakeEventPublisher } from "@test/fakes/fake-event-publisher";
import { FixedClock } from "@test/fakes/fixed-clock";
import { InMemoryUnitOfWork } from "@test/fakes/in-memory-unit-of-work";
import { SpyLogger } from "@test/fakes/spy-logger";
import { InMemoryOutboxRepository } from "@test/repositories/in-memory-outbox.repository";
import { OutboxRelay } from "./outbox-relay";

const INTERVAL_MS = 1000;

const events = (count: number) =>
  Array.from({ length: count }, (_, i) => {
    const at = new Date(Date.UTC(2026, 11, 8, 15, i));
    return new OrderPaymentFailed(`order-${i}`, at, {
      failedAt: at.toISOString(),
      reason: "Recusado",
    });
  });

/** Simula o banco fora do ar nas primeiras `failures` chamadas. */
class FlakyOutboxRepository extends InMemoryOutboxRepository {
  constructor(private failures: number) {
    super();
  }

  override claimPending(limit: number): Promise<OutboxMessage[]> {
    if (this.failures > 0) {
      this.failures--;
      return Promise.reject(new Error("Postgres fora do ar"));
    }
    return super.claimPending(limit);
  }
}

describe("OutboxRelay", () => {
  let publisher: FakeEventPublisher;
  let logger: SpyLogger;
  let relay: OutboxRelay | null;

  const startRelay = (outbox: InMemoryOutboxRepository, batchSize = 10) => {
    relay = new OutboxRelay(
      new PublishOutboxBatch(
        new InMemoryUnitOfWork({ outbox }),
        publisher,
        new FixedClock(),
        logger,
      ),
      { intervalMs: INTERVAL_MS, batchSize },
      logger,
    );
    relay.start();
    return relay;
  };

  beforeEach(() => {
    vi.useFakeTimers();
    publisher = new FakeEventPublisher();
    logger = new SpyLogger();
    relay = null;
  });

  afterEach(async () => {
    await relay?.stop();
    vi.useRealTimers();
  });

  it("publica as pendentes ao iniciar e volta a olhar a cada intervalo", async () => {
    const outbox = new InMemoryOutboxRepository();
    await outbox.add("order", events(1));
    startRelay(outbox);
    await vi.advanceTimersByTimeAsync(0);

    expect(publisher.published).toHaveLength(1);

    await outbox.add("order", events(3).slice(1));
    await vi.advanceTimersByTimeAsync(INTERVAL_MS - 1);
    expect(publisher.published).toHaveLength(1);

    await vi.advanceTimersByTimeAsync(1);
    expect(publisher.published).toHaveLength(3);
  });

  it("lote cheio: continua na hora até esvaziar, sem esperar o intervalo", async () => {
    const outbox = new InMemoryOutboxRepository();
    await outbox.add("order", events(5));
    startRelay(outbox, 2);
    await vi.advanceTimersByTimeAsync(0);

    expect(publisher.published).toHaveLength(5);
  });

  it("falha de publicação: espera o intervalo antes de tentar de novo", async () => {
    const outbox = new InMemoryOutboxRepository();
    await outbox.add("order", events(2));
    publisher.failWhen = () => true;
    startRelay(outbox, 2);
    await vi.advanceTimersByTimeAsync(0);

    publisher.failWhen = () => false;
    expect(publisher.published).toHaveLength(0);

    await vi.advanceTimersByTimeAsync(INTERVAL_MS);
    expect(publisher.published).toHaveLength(2);
  });

  it("exceção no lote (banco fora do ar) é logada e o loop continua", async () => {
    const outbox = new FlakyOutboxRepository(1);
    await outbox.add("order", events(1));
    startRelay(outbox);
    await vi.advanceTimersByTimeAsync(0);

    expect(logger.entries).toContainEqual(
      expect.objectContaining({
        level: "error",
        message: "outbox.relay_batch_failed",
      }),
    );
    expect(publisher.published).toHaveLength(0);

    await vi.advanceTimersByTimeAsync(INTERVAL_MS);
    expect(publisher.published).toHaveLength(1);
  });

  it("stop acorda o loop parado no intervalo e não publica mais nada", async () => {
    const outbox = new InMemoryOutboxRepository();
    const started = startRelay(outbox);
    await vi.advanceTimersByTimeAsync(0);

    await started.stop();
    await outbox.add("order", events(1));
    await vi.advanceTimersByTimeAsync(INTERVAL_MS * 5);

    expect(publisher.published).toHaveLength(0);
    expect(logger.entries.at(-1)).toMatchObject({
      message: "outbox.relay_stopped",
    });
  });
});
