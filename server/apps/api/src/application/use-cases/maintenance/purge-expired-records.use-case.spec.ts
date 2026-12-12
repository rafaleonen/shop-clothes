import { beforeEach, describe, expect, it } from "vitest";
import type { IdempotencyRecord } from "@/application/ports/idempotency";
import type { InboxMessage } from "@/application/ports/inbox";
import type { OutboxMessage } from "@/application/ports/outbox";
import { FixedClock } from "@test/fakes/fixed-clock";
import { InMemoryJobLock } from "@test/fakes/in-memory-job-lock";
import { InMemoryUnitOfWork } from "@test/fakes/in-memory-unit-of-work";
import { SpyLogger } from "@test/fakes/spy-logger";
import { InMemoryIdempotencyRepository } from "@test/repositories/in-memory-idempotency.repository";
import { InMemoryInboxRepository } from "@test/repositories/in-memory-inbox.repository";
import { InMemoryOutboxRepository } from "@test/repositories/in-memory-outbox.repository";
import {
  PURGE_EXPIRED_RECORDS_JOB,
  PurgeExpiredRecords,
  type RetentionPolicy,
} from "./purge-expired-records.use-case";

const NOW = new Date("2026-12-10T12:00:00Z");
const HOUR = 60 * 60 * 1000;
/** `hours` horas antes de NOW. */
const ago = (hours: number) => new Date(NOW.getTime() - hours * HOUR);

const POLICY: RetentionPolicy = { outboxHours: 168, inboxHours: 168, idempotencyKeyHours: 24, batchSize: 100 };

const outboxMessage = (id: string, publishedAt: Date | null, createdAt = ago(500)): OutboxMessage => ({
  id,
  aggregateType: "order",
  aggregateId: "order-1",
  type: "order.paid",
  payload: {},
  headers: {},
  createdAt,
  publishedAt,
});
const inboxMessage = (messageId: string, processedAt: Date): InboxMessage => ({
  messageId,
  consumer: "api.stock-release",
  processedAt,
});
const idempotencyKey = (key: string, createdAt: Date): IdempotencyRecord => ({
  userId: "user-1",
  scope: "place_order",
  key,
  fingerprint: "cardLast4=0001",
  resourceId: "order-1",
  createdAt,
});

describe("PurgeExpiredRecords", () => {
  let outbox: InMemoryOutboxRepository;
  let inbox: InMemoryInboxRepository;
  let idempotencyKeys: InMemoryIdempotencyRepository;
  let jobLocks: InMemoryJobLock;
  let uow: InMemoryUnitOfWork;
  let logger: SpyLogger;

  const purge = (policy: Partial<RetentionPolicy> = {}) => {
    uow = new InMemoryUnitOfWork({ outbox, inbox, idempotencyKeys, jobLocks });
    return new PurgeExpiredRecords(uow, { ...POLICY, ...policy }, new FixedClock(NOW), logger).execute();
  };

  beforeEach(() => {
    outbox = new InMemoryOutboxRepository([
      outboxMessage("publicada-velha", ago(169)),
      outboxMessage("publicada-no-limite", ago(168)), // exatamente no corte: fica (< corte)
      outboxMessage("publicada-recente", ago(1)),
      outboxMessage("pendente-velha", null), // nunca é apagada
    ]);
    inbox = new InMemoryInboxRepository([inboxMessage("velha", ago(200)), inboxMessage("recente", ago(2))]);
    idempotencyKeys = new InMemoryIdempotencyRepository([
      idempotencyKey("vencida", ago(25)),
      idempotencyKey("valida", ago(23)),
    ]);
    jobLocks = new InMemoryJobLock();
    logger = new SpyLogger();
  });

  it("apaga o que passou da retenção de cada tabela; pendentes do outbox ficam", async () => {
    const result = await purge();

    expect(result).toEqual({ outbox: 1, inbox: 1, idempotencyKeys: 1, skipped: false });
    expect(outbox.items.map((m) => m.id)).toEqual(["publicada-no-limite", "publicada-recente", "pendente-velha"]);
    expect(inbox.items.map((m) => m.messageId)).toEqual(["recente"]);
    expect(idempotencyKeys.items.map((r) => r.key)).toEqual(["valida"]);
    expect(logger.entries.at(-1)).toEqual({ level: "info", message: "retention.purged", ctx: result });
  });

  it("apaga em lotes, uma transação com o lock por lote, até um lote parcial", async () => {
    outbox = new InMemoryOutboxRepository(
      Array.from({ length: 5 }, (_, i) => outboxMessage(`p-${i}`, ago(200))),
    );

    const result = await purge({ batchSize: 2 });

    expect(result.outbox).toBe(5);
    expect(outbox.items).toEqual([]);
    // outbox: 2 + 2 + 1 (parcial); inbox: 1 (parcial); keys: 1 (parcial).
    expect(uow.commits).toBe(5);
    expect(jobLocks.attempts).toEqual(Array.from({ length: 5 }, () => PURGE_EXPIRED_RECORDS_JOB));
  });

  it("lote exatamente cheio: confere o próximo, que vem vazio", async () => {
    outbox = new InMemoryOutboxRepository([outboxMessage("a", ago(200)), outboxMessage("b", ago(200))]);

    expect((await purge({ batchSize: 2 })).outbox).toBe(2);
    expect(uow.commits).toBe(2 + 1 + 1); // outbox 2 + vazio, inbox, keys
  });

  it("outra réplica com o lock → para sem apagar nada e devolve skipped", async () => {
    jobLocks.heldElsewhere.add(PURGE_EXPIRED_RECORDS_JOB);

    const result = await purge();

    expect(result).toEqual({ outbox: 0, inbox: 0, idempotencyKeys: 0, skipped: true });
    expect(outbox.items).toHaveLength(4);
    expect(inbox.items).toHaveLength(2);
    expect(idempotencyKeys.items).toHaveLength(2);
    expect(logger.entries.at(-1)).toMatchObject({ message: "retention.purge_skipped" });
  });

  it("nada vencido → zeros, uma transação por tabela", async () => {
    outbox = new InMemoryOutboxRepository([outboxMessage("recente", ago(1))]);
    inbox = new InMemoryInboxRepository();
    idempotencyKeys = new InMemoryIdempotencyRepository();

    expect(await purge()).toEqual({ outbox: 0, inbox: 0, idempotencyKeys: 0, skipped: false });
    expect(uow.commits).toBe(3);
  });
});
