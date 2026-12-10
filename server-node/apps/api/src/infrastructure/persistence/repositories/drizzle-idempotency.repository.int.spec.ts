import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import type { IdempotencyRecord } from "@/application/ports/idempotency";
import { makeUser } from "@test/factories/make-user";
import { expectRight } from "@test/helpers/either";
import { startTestDatabase, type TestDatabase } from "@test/helpers/postgres";
import { DrizzleUserRepository } from "./drizzle-user.repository";
import { DrizzleIdempotencyRepository } from "./drizzle-idempotency.repository";

const USER_ID = "00000000-0000-4000-8000-000000000001";
const T1 = new Date("2026-01-01T10:00:00.123Z");

const record = (override: Partial<IdempotencyRecord> = {}): IdempotencyRecord => ({
  userId: USER_ID,
  scope: "place_order",
  key: "checkout-1",
  fingerprint: "cardLast4=0001",
  resourceId: "order-1",
  createdAt: T1,
  ...override,
});

/** Sinal para forçar o rollback de uma transação no teste. */
class Rollback extends Error {}

describe("DrizzleIdempotencyRepository", () => {
  let database: TestDatabase;
  let repository: DrizzleIdempotencyRepository;

  beforeAll(async () => {
    database = await startTestDatabase();
    repository = new DrizzleIdempotencyRepository(database.db);
  }, 120_000);

  afterAll(async () => {
    await database.stop();
  });

  beforeEach(async () => {
    await database.truncate();
    expectRight(await new DrizzleUserRepository(database.db).create(makeUser({}, USER_ID)));
  });

  it("registra a chave (true) e a devolve no find", async () => {
    expect(await repository.register(record())).toBe(true);

    expect(await repository.find(record())).toEqual(record());
  });

  it("chave inexistente → null", async () => {
    expect(await repository.find(record())).toBeNull();
  });

  it("mesma chave de novo → false, mantendo o primeiro registro", async () => {
    await repository.register(record());

    expect(await repository.register(record({ fingerprint: "outro", resourceId: "order-2" }))).toBe(false);
    expect(await repository.find(record())).toEqual(record());
  });

  it.each([
    ["outro scope", { scope: "outro_scope" }],
    ["outra chave", { key: "checkout-2" }],
  ])("%s é outro registro", async (_, override) => {
    await repository.register(record());

    expect(await repository.register(record(override))).toBe(true);
  });

  it("concorrência: o segundo INSERT espera a transação aberta; depois do commit dela devolve false", async () => {
    let release!: () => void;
    const holding = new Promise<void>((resolve) => (release = resolve));
    let registered!: () => void;
    const firstRegistered = new Promise<void>((resolve) => (registered = resolve));

    const first = database.db.transaction(async (tx) => {
      const inserted = await new DrizzleIdempotencyRepository(tx).register(record());
      registered();
      await holding;
      return inserted;
    });
    await firstRegistered;

    let secondDone = false;
    const second = repository.register(record({ resourceId: "order-2" })).then((inserted) => {
      secondDone = true;
      return inserted;
    });
    await new Promise((resolve) => setTimeout(resolve, 200));
    expect(secondDone).toBe(false); // bloqueado no índice da PK

    release();

    expect(await first).toBe(true);
    expect(await second).toBe(false);
    expect((await repository.find(record()))?.resourceId).toBe("order-1");
  });

  it("concorrência: se a transação aberta fizer rollback, o segundo INSERT passa", async () => {
    let release!: () => void;
    const holding = new Promise<void>((resolve) => (release = resolve));
    let registered!: () => void;
    const firstRegistered = new Promise<void>((resolve) => (registered = resolve));

    const first = database.db
      .transaction(async (tx) => {
        await new DrizzleIdempotencyRepository(tx).register(record());
        registered();
        await holding;
        throw new Rollback();
      })
      .catch((error: unknown) => error);
    await firstRegistered;

    const second = repository.register(record({ resourceId: "order-2" }));
    release();

    expect(await first).toBeInstanceOf(Rollback);
    expect(await second).toBe(true);
    expect((await repository.find(record()))?.resourceId).toBe("order-2");
  });

  it("chave acima de 255 caracteres é barrada pelo CHECK do banco", async () => {
    await expect(repository.register(record({ key: "k".repeat(256) }))).rejects.toThrow();
    const { rows } = await database.db.execute(sql`SELECT count(*)::int AS n FROM idempotency_keys`);
    expect(rows).toEqual([{ n: 0 }]);
  });

  describe("deleteCreatedBefore (retenção)", () => {
    const LATER = new Date("2026-01-02T10:00:00Z");

    it("apaga as chaves criadas antes do corte, em lotes; depois a chave vale como nova", async () => {
      await repository.register(record({ key: "velha-1" }));
      await repository.register(record({ key: "velha-2" }));
      await repository.register(record({ key: "nova", createdAt: LATER }));

      expect(await repository.deleteCreatedBefore(LATER, 1)).toBe(1);
      expect(await repository.deleteCreatedBefore(LATER, 100)).toBe(1);
      expect(await repository.deleteCreatedBefore(LATER, 100)).toBe(0);

      expect(await repository.find(record({ key: "nova" }))).not.toBeNull();
      expect(await repository.find(record({ key: "velha-1" }))).toBeNull();
      expect(await repository.register(record({ key: "velha-1", createdAt: LATER }))).toBe(true);
    });
  });
});
