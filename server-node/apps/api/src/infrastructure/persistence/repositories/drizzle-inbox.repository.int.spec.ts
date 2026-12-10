import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { asc, sql } from "drizzle-orm";
import { startTestDatabase, type TestDatabase } from "@test/helpers/postgres";
import { inboxMessages } from "../drizzle/schema";
import { DrizzleInboxRepository } from "./drizzle-inbox.repository";

const MESSAGE_1 = "00000000-0000-4000-8000-000000000001";
const MESSAGE_2 = "00000000-0000-4000-8000-000000000002";
const STOCK_RELEASE = "api.stock-release";
const BEST_SELLERS = "api.best-sellers";

const T1 = new Date("2026-01-01T10:00:00.123Z");
const T2 = new Date("2026-01-01T11:00:00Z");

/** Sinal para forçar o rollback de uma transação no teste. */
class Rollback extends Error {}

describe("DrizzleInboxRepository", () => {
  let database: TestDatabase;
  let repository: DrizzleInboxRepository;

  /** As linhas gravadas (a inbox não tem leitura na porta). */
  const rows = async () =>
    (
      await database.db
        .select()
        .from(inboxMessages)
        .orderBy(asc(inboxMessages.messageId), asc(inboxMessages.consumer))
    ).map((row) => ({ ...row, processedAt: new Date(row.processedAt) }));

  beforeAll(async () => {
    database = await startTestDatabase();
    repository = new DrizzleInboxRepository(database.db);
  }, 120_000);

  afterAll(async () => {
    await database.stop();
  });

  beforeEach(async () => {
    await database.truncate();
  });

  it("primeira vez devolve true e grava a mensagem", async () => {
    expect(
      await repository.register({
        messageId: MESSAGE_1,
        consumer: STOCK_RELEASE,
        processedAt: T1,
      }),
    ).toBe(true);

    expect(await rows()).toEqual([
      { messageId: MESSAGE_1, consumer: STOCK_RELEASE, processedAt: T1 },
    ]);
  });

  it("mesma mensagem no mesmo consumer devolve false e mantém o primeiro registro", async () => {
    await repository.register({
      messageId: MESSAGE_1,
      consumer: STOCK_RELEASE,
      processedAt: T1,
    });

    expect(
      await repository.register({
        messageId: MESSAGE_1,
        consumer: STOCK_RELEASE,
        processedAt: T2,
      }),
    ).toBe(false);

    expect(await rows()).toEqual([
      { messageId: MESSAGE_1, consumer: STOCK_RELEASE, processedAt: T1 },
    ]);
  });

  it("a mesma mensagem é nova para outro consumer", async () => {
    await repository.register({
      messageId: MESSAGE_1,
      consumer: STOCK_RELEASE,
      processedAt: T1,
    });

    expect(
      await repository.register({
        messageId: MESSAGE_1,
        consumer: BEST_SELLERS,
        processedAt: T2,
      }),
    ).toBe(true);
    expect(await rows()).toHaveLength(2);
  });

  it("outra mensagem no mesmo consumer é nova", async () => {
    await repository.register({
      messageId: MESSAGE_1,
      consumer: STOCK_RELEASE,
      processedAt: T1,
    });

    expect(
      await repository.register({
        messageId: MESSAGE_2,
        consumer: STOCK_RELEASE,
        processedAt: T1,
      }),
    ).toBe(true);
  });

  describe("dentro de uma transação", () => {
    it("a duplicata não aborta a transação: dá para continuar e commitar", async () => {
      await repository.register({
        messageId: MESSAGE_1,
        consumer: STOCK_RELEASE,
        processedAt: T1,
      });

      await database.db.transaction(async (tx) => {
        const inbox = new DrizzleInboxRepository(tx);
        expect(
          await inbox.register({
            messageId: MESSAGE_1,
            consumer: STOCK_RELEASE,
            processedAt: T2,
          }),
        ).toBe(false);

        await expect(tx.execute(sql`SELECT 1`)).resolves.toBeDefined();
        expect(
          await inbox.register({
            messageId: MESSAGE_2,
            consumer: STOCK_RELEASE,
            processedAt: T2,
          }),
        ).toBe(true);
      });

      expect((await rows()).map((r) => r.messageId)).toEqual([
        MESSAGE_1,
        MESSAGE_2,
      ]);
    });

    it("rollback desfaz o registro: a próxima entrega processa de novo", async () => {
      await expect(
        database.db.transaction(async (tx) => {
          expect(
            await new DrizzleInboxRepository(tx).register({
              messageId: MESSAGE_1,
              consumer: STOCK_RELEASE,
              processedAt: T1,
            }),
          ).toBe(true);
          throw new Rollback(); // o efeito de negócio falhou
        }),
      ).rejects.toBeInstanceOf(Rollback);

      expect(await rows()).toEqual([]);
      expect(
        await repository.register({
          messageId: MESSAGE_1,
          consumer: STOCK_RELEASE,
          processedAt: T2,
        }),
      ).toBe(true);
    });
  });

  describe("deleteProcessedBefore (retenção)", () => {
    beforeEach(async () => {
      await repository.register({ messageId: MESSAGE_1, consumer: STOCK_RELEASE, processedAt: T1 });
      await repository.register({ messageId: MESSAGE_1, consumer: BEST_SELLERS, processedAt: T1 });
      await repository.register({ messageId: MESSAGE_2, consumer: STOCK_RELEASE, processedAt: T2 });
    });

    it("apaga os processados antes do corte (pela tupla da PK), em lotes", async () => {
      expect(await repository.deleteProcessedBefore(T2, 1)).toBe(1);
      expect(await repository.deleteProcessedBefore(T2, 100)).toBe(1);

      expect(await rows()).toEqual([{ messageId: MESSAGE_2, consumer: STOCK_RELEASE, processedAt: T2 }]);
    });

    it("depois de apagado, a mesma mensagem volta a ser nova", async () => {
      await repository.deleteProcessedBefore(T2, 100);

      expect(await repository.register({ messageId: MESSAGE_1, consumer: STOCK_RELEASE, processedAt: T2 })).toBe(true);
    });
  });
});
