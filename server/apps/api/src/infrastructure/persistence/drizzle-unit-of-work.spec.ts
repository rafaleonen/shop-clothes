import { describe, expect, it } from "vitest";
import { left, right } from "@/core/either";
import { expectLeft, expectRight } from "@test/helpers/either";
import { LockTimeoutError } from "@/application/errors/lock-timeout.error";
import type { Database } from "./client";
import { DrizzleUnitOfWork } from "./drizzle-unit-of-work";

/**
 * Imita o contrato do `db.transaction` do Drizzle: COMMIT se o callback resolve, ROLLBACK
 * se ele lança (e a exceção sobe). A transação de verdade é coberta pelo teste de integração.
 */
function fakeDatabase() {
  const outcome: { value?: "commit" | "rollback" } = {};
  const db = {
    transaction: async (callback: (tx: unknown) => Promise<unknown>) => {
      try {
        const result = await callback({});
        outcome.value = "commit";
        return result;
      } catch (error) {
        outcome.value = "rollback";
        throw error;
      }
    },
  } as unknown as Database;
  return { db, outcome };
}

describe("DrizzleUnitOfWork", () => {
  it("faz commit e devolve o right", async () => {
    const { db, outcome } = fakeDatabase();
    const uow = new DrizzleUnitOfWork(db);

    const result = await uow.run(() => Promise.resolve(right("order-1")));

    expect(expectRight(result)).toBe("order-1");
    expect(outcome.value).toBe("commit");
  });

  it("faz rollback num left e devolve o mesmo left (não lança)", async () => {
    const { db, outcome } = fakeDatabase();
    const uow = new DrizzleUnitOfWork(db);
    const error = new Error("slug em uso");

    const result = await uow.run(() => Promise.resolve(left(error)));

    expect(expectLeft(result)).toBe(error);
    expect(outcome.value).toBe("rollback");
  });

  it("faz rollback numa exceção e deixa a exceção subir", async () => {
    const { db, outcome } = fakeDatabase();
    const uow = new DrizzleUnitOfWork(db);
    const bug = new RangeError("bug");

    await expect(uow.run(() => Promise.reject(bug))).rejects.toBe(bug);
    expect(outcome.value).toBe("rollback");
  });

  it("lock que estourou o lock_timeout (55P03, embrulhado pelo Drizzle) vira LockTimeoutError", async () => {
    const { db, outcome } = fakeDatabase();
    const uow = new DrizzleUnitOfWork(db);
    const pgError = Object.assign(new Error("canceling statement due to lock timeout"), { code: "55P03" });
    const drizzleError = new Error("Failed query", { cause: pgError });

    const run = uow.run(() => Promise.reject(drizzleError));

    await expect(run).rejects.toBeInstanceOf(LockTimeoutError);
    await expect(run).rejects.toMatchObject({ cause: drizzleError });
    expect(outcome.value).toBe("rollback");
  });

  it("entrega ao callback todos os repositórios", async () => {
    const { db } = fakeDatabase();
    const uow = new DrizzleUnitOfWork(db);

    const result = await uow.run((repositories) =>
      Promise.resolve(right(Object.keys(repositories).sort())),
    );

    expect(expectRight(result)).toEqual([
      "categories",
      "idempotencyKeys",
      "inbox",
      "jobLocks",
      "orders",
      "outbox",
      "products",
      "refreshTokens",
      "stock",
      "users",
    ]);
  });
});
