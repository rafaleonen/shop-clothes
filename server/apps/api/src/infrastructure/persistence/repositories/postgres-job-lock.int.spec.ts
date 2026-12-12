import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { startTestDatabase, type TestDatabase } from "@test/helpers/postgres";
import { PostgresJobLock } from "./postgres-job-lock";

describe("PostgresJobLock", () => {
  let database: TestDatabase;

  beforeAll(async () => {
    database = await startTestDatabase();
  }, 120_000);

  afterAll(async () => {
    await database.stop();
  });

  it("uma transação por vez: a outra recebe false sem esperar; outro job é independente", async () => {
    let release!: () => void;
    const holding = new Promise<void>((resolve) => (release = resolve));
    let acquired!: (value: boolean) => void;
    const firstAcquired = new Promise<boolean>((resolve) => (acquired = resolve));

    const holder = database.db.transaction(async (tx) => {
      acquired(await new PostgresJobLock(tx).tryAcquire("purge"));
      await holding;
    });
    expect(await firstAcquired).toBe(true);

    try {
      const [same, other] = await database.db.transaction(async (tx) => {
        const lock = new PostgresJobLock(tx);
        return [await lock.tryAcquire("purge"), await lock.tryAcquire("outro-job")];
      });
      expect(same).toBe(false);
      expect(other).toBe(true);
    } finally {
      release();
      await holder;
    }
  });

  it("o lock sai no fim da transação (commit), sem release", async () => {
    await database.db.transaction((tx) => new PostgresJobLock(tx).tryAcquire("purge"));

    expect(await database.db.transaction((tx) => new PostgresJobLock(tx).tryAcquire("purge"))).toBe(true);
  });
});
