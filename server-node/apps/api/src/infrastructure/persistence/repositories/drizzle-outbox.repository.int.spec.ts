import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { asc } from "drizzle-orm";
import type { DomainEvent } from "@/core/domain-event";
import { startTestDatabase, type TestDatabase } from "@test/helpers/postgres";
import { outboxMessages } from "../drizzle/schema";
import { DrizzleOutboxRepository } from "./drizzle-outbox.repository";

const ORDER_ID = "00000000-0000-4000-8000-000000000001";
const OTHER_ORDER_ID = "00000000-0000-4000-8000-000000000002";
const MISSING_ID = "00000000-0000-4000-8000-0000000000ff";
const HEADERS = {
  traceparent: "00-0af7651916cd43dd8448eb211c80319c-b7ad6b7169203331-01",
};

const T1 = new Date("2026-01-01T10:00:00.123Z");
const T2 = new Date("2026-01-01T10:01:00Z");
const T3 = new Date("2026-01-01T10:02:00Z");
const PUBLISHED_AT = new Date("2026-01-01T12:00:00Z");

/** Evento com id fixo (UUID: a coluna id é uuid) e `occurredAt` escolhido pelo teste. */
const event = (
  n: number,
  occurredAt: Date,
  override: Partial<DomainEvent> = {},
): DomainEvent => ({
  eventId: `00000000-0000-4000-8000-0000000001${String(n).padStart(2, "0")}`,
  name: "order.paid",
  aggregateId: ORDER_ID,
  occurredAt,
  payload: { orderId: ORDER_ID, items: [{ productId: "p1", quantity: 2 }] },
  ...override,
});

/** Sinal para forçar o rollback de uma transação no teste. */
class Rollback extends Error {}

describe("DrizzleOutboxRepository", () => {
  let database: TestDatabase;
  let repository: DrizzleOutboxRepository;

  /** As linhas gravadas, em ordem de created_at. */
  const rows = async () =>
    database.db
      .select()
      .from(outboxMessages)
      .orderBy(asc(outboxMessages.createdAt));

  beforeAll(async () => {
    database = await startTestDatabase();
    repository = new DrizzleOutboxRepository(database.db);
  }, 120_000);

  afterAll(async () => {
    await database.stop();
  });

  beforeEach(async () => {
    await database.truncate();
  });

  describe("add", () => {
    it("grava os eventos como pendentes, com created_at = occurredAt", async () => {
      await repository.add("order", [event(1, T1)], HEADERS);

      const [row] = await rows();
      expect(row).toMatchObject({
        id: event(1, T1).eventId,
        aggregateType: "order",
        aggregateId: ORDER_ID,
        type: "order.paid",
        payload: {
          orderId: ORDER_ID,
          items: [{ productId: "p1", quantity: 2 }],
        },
        headers: HEADERS,
        publishedAt: null,
      });
      expect(new Date(row?.createdAt ?? "")).toEqual(T1);
    });

    it("grava vários eventos de uma vez, com os mesmos headers", async () => {
      await repository.add(
        "order",
        [
          event(1, T1),
          event(2, T2, { name: "order.shipped", aggregateId: OTHER_ORDER_ID }),
        ],
        HEADERS,
      );

      expect(
        (await rows()).map((r) => [r.type, r.aggregateId, r.headers]),
      ).toEqual([
        ["order.paid", ORDER_ID, HEADERS],
        ["order.shipped", OTHER_ORDER_ID, HEADERS],
      ]);
    });

    it("sem headers grava objeto vazio", async () => {
      await repository.add("order", [event(1, T1)]);

      expect((await rows())[0]?.headers).toEqual({});
    });

    it("lista vazia não grava nada", async () => {
      await repository.add("order", [], HEADERS);

      expect(await rows()).toEqual([]);
    });

    it("o mesmo evento gravado duas vezes lança e não grava o lote", async () => {
      await repository.add("order", [event(1, T1)]);

      await expect(
        repository.add("order", [event(2, T2), event(1, T1)]),
      ).rejects.toThrow();
      expect((await rows()).map((r) => r.id)).toEqual([event(1, T1).eventId]);
    });

    it("rollback da transação desfaz os eventos (junto com o agregado)", async () => {
      await expect(
        database.db.transaction(async (tx) => {
          await new DrizzleOutboxRepository(tx).add("order", [event(1, T1)]);
          throw new Rollback();
        }),
      ).rejects.toBeInstanceOf(Rollback);

      expect(await rows()).toEqual([]);
    });
  });

  describe("claimPending", () => {
    it("devolve as pendentes da mais antiga para a mais nova, como OutboxMessage", async () => {
      // gravadas fora de ordem: quem manda é o occurredAt
      await repository.add("order", [event(3, T3), event(1, T1)], HEADERS);
      await repository.add("order", [event(2, T2)], HEADERS);

      const claimed = await database.db.transaction((tx) =>
        new DrizzleOutboxRepository(tx).claimPending(10),
      );

      expect(claimed.map((m) => m.createdAt)).toEqual([T1, T2, T3]);
      expect(claimed[0]).toEqual({
        id: event(1, T1).eventId,
        aggregateType: "order",
        aggregateId: ORDER_ID,
        type: "order.paid",
        payload: {
          orderId: ORDER_ID,
          items: [{ productId: "p1", quantity: 2 }],
        },
        headers: HEADERS,
        createdAt: T1,
        publishedAt: null,
      });
    });

    it("respeita o limite", async () => {
      await repository.add("order", [event(1, T1), event(2, T2), event(3, T3)]);

      const claimed = await database.db.transaction((tx) =>
        new DrizzleOutboxRepository(tx).claimPending(2),
      );

      expect(claimed.map((m) => m.createdAt)).toEqual([T1, T2]);
    });

    it("ignora as já publicadas", async () => {
      await repository.add("order", [event(1, T1), event(2, T2)]);
      await repository.markPublished([event(1, T1).eventId], PUBLISHED_AT);

      const claimed = await database.db.transaction((tx) =>
        new DrizzleOutboxRepository(tx).claimPending(10),
      );

      expect(claimed.map((m) => m.id)).toEqual([event(2, T2).eventId]);
    });

    it("sem pendentes devolve lista vazia", async () => {
      expect(
        await database.db.transaction((tx) =>
          new DrizzleOutboxRepository(tx).claimPending(10),
        ),
      ).toEqual([]);
    });

    it("dois relays em paralelo não pegam as mesmas mensagens (SKIP LOCKED)", async () => {
      await repository.add("order", [event(1, T1), event(2, T2), event(3, T3)]);

      let second: string[] = [];
      const first = await database.db.transaction(async (txA) => {
        const claimedA = await new DrizzleOutboxRepository(txA).claimPending(2);

        // Outra conexão, enquanto A ainda segura as travas: não espera, pula as travadas.
        second = (
          await database.db.transaction((txB) =>
            new DrizzleOutboxRepository(txB).claimPending(10),
          )
        ).map((m) => m.id);

        return claimedA.map((m) => m.id);
      });

      expect(first).toEqual([event(1, T1).eventId, event(2, T2).eventId]);
      expect(second).toEqual([event(3, T3).eventId]);
    });

    it("sem markPublished, a trava acaba no fim da transação e a mensagem volta a ser pega", async () => {
      await repository.add("order", [event(1, T1)]);
      await expect(
        database.db.transaction(async (tx) => {
          await new DrizzleOutboxRepository(tx).claimPending(10);
          throw new Rollback(); // o broker falhou: o relay desiste deste lote
        }),
      ).rejects.toBeInstanceOf(Rollback);

      const claimed = await database.db.transaction((tx) =>
        new DrizzleOutboxRepository(tx).claimPending(10),
      );

      expect(claimed.map((m) => m.id)).toEqual([event(1, T1).eventId]);
    });
  });

  describe("markPublished", () => {
    it("marca a data de publicação só das mensagens indicadas", async () => {
      await repository.add("order", [event(1, T1), event(2, T2)]);

      await repository.markPublished([event(1, T1).eventId], PUBLISHED_AT);

      const [published, pending] = await rows();
      expect(new Date(published?.publishedAt ?? "")).toEqual(PUBLISHED_AT);
      expect(pending?.publishedAt).toBeNull();
    });

    it("mantém a data da primeira publicação", async () => {
      await repository.add("order", [event(1, T1)]);
      await repository.markPublished([event(1, T1).eventId], PUBLISHED_AT);

      await repository.markPublished(
        [event(1, T1).eventId],
        new Date("2026-01-02T00:00:00Z"),
      );

      expect(new Date((await rows())[0]?.publishedAt ?? "")).toEqual(
        PUBLISHED_AT,
      );
    });

    it("aceita ids repetidos e ignora os inexistentes", async () => {
      await repository.add("order", [event(1, T1)]);

      await repository.markPublished(
        [event(1, T1).eventId, event(1, T1).eventId, MISSING_ID],
        PUBLISHED_AT,
      );

      const all = await rows();
      expect(all).toHaveLength(1);
      expect(new Date(all[0]?.publishedAt ?? "")).toEqual(PUBLISHED_AT);
    });

    it("lista vazia não altera nada", async () => {
      await repository.add("order", [event(1, T1)]);

      await repository.markPublished([], PUBLISHED_AT);

      expect((await rows())[0]?.publishedAt).toBeNull();
    });

    it("claim + markPublished na mesma transação: o fluxo do relay", async () => {
      await repository.add("order", [event(1, T1), event(2, T2)]);

      await database.db.transaction(async (tx) => {
        const outbox = new DrizzleOutboxRepository(tx);
        const claimed = await outbox.claimPending(10);
        await outbox.markPublished(
          claimed.map((m) => m.id),
          PUBLISHED_AT,
        );
      });

      const next = await database.db.transaction((tx) =>
        new DrizzleOutboxRepository(tx).claimPending(10),
      );
      expect(next).toEqual([]);
    });
  });

  describe("deletePublishedBefore (retenção)", () => {
    const CUTOFF = new Date("2026-01-08T00:00:00Z");

    beforeEach(async () => {
      await repository.add("order", [event(1, T1), event(2, T2), event(3, T3), event(4, T3)]);
      await repository.markPublished([event(1, T1).eventId, event(2, T2).eventId], PUBLISHED_AT); // velhas
      await repository.markPublished([event(3, T3).eventId], CUTOFF); // no corte: fica
      // event 4: pendente, mais antiga que o corte, nunca é apagada.
    });

    it("apaga só as publicadas antes do corte e devolve quantas", async () => {
      expect(await repository.deletePublishedBefore(CUTOFF, 100)).toBe(2);

      expect((await rows()).map((r) => r.id).sort()).toEqual([event(3, T3).eventId, event(4, T3).eventId]);
    });

    it("respeita o limite do lote", async () => {
      expect(await repository.deletePublishedBefore(CUTOFF, 1)).toBe(1);
      expect(await repository.deletePublishedBefore(CUTOFF, 1)).toBe(1);
      expect(await repository.deletePublishedBefore(CUTOFF, 1)).toBe(0);
      expect(await rows()).toHaveLength(2);
    });
  });
});
