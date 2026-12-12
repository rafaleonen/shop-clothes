import { and, eq, lt, sql } from "drizzle-orm";
import type {
  IdempotencyKeyRef,
  IdempotencyRecord,
  IdempotencyRepository,
} from "@/application/ports/idempotency";
import type { DB } from "../client";
import { idempotencyKeys } from "../drizzle/schema";

export class DrizzleIdempotencyRepository implements IdempotencyRepository {
  constructor(private readonly db: DB) {}

  async find({ userId, scope, key }: IdempotencyKeyRef): Promise<IdempotencyRecord | null> {
    const [row] = await this.db
      .select()
      .from(idempotencyKeys)
      .where(
        and(
          eq(idempotencyKeys.userId, userId),
          eq(idempotencyKeys.scope, scope),
          eq(idempotencyKeys.key, key),
        ),
      )
      .limit(1);
    if (!row) return null;

    return {
      userId: row.userId,
      scope: row.scope,
      key: row.key,
      fingerprint: row.requestFingerprint,
      resourceId: row.resourceId,
      createdAt: new Date(row.createdAt),
    };
  }

  async register(record: IdempotencyRecord): Promise<boolean> {
    // Uma transação concorrente com a mesma chave ainda aberta: o INSERT espera por ela no índice
    // da PK. Depois do commit dela, o conflito vira DO NOTHING (RETURNING vazio); depois de um
    // rollback, este INSERT passa.
    const inserted = await this.db
      .insert(idempotencyKeys)
      .values({
        userId: record.userId,
        scope: record.scope,
        key: record.key,
        requestFingerprint: record.fingerprint,
        resourceId: record.resourceId,
        createdAt: record.createdAt.toISOString(),
      })
      .onConflictDoNothing({
        target: [idempotencyKeys.userId, idempotencyKeys.scope, idempotencyKeys.key],
      })
      .returning({ key: idempotencyKeys.key });

    return inserted.length > 0;
  }

  async deleteCreatedBefore(cutoff: Date, limit: number): Promise<number> {
    const batch = this.db
      .select({
        userId: idempotencyKeys.userId,
        scope: idempotencyKeys.scope,
        key: idempotencyKeys.key,
      })
      .from(idempotencyKeys)
      .where(lt(idempotencyKeys.createdAt, cutoff.toISOString()))
      .limit(limit)
      .for("update", { skipLocked: true });

    const deleted = await this.db
      .delete(idempotencyKeys)
      .where(
        sql`(${idempotencyKeys.userId}, ${idempotencyKeys.scope}, ${idempotencyKeys.key}) IN (${batch})`,
      )
      .returning({ key: idempotencyKeys.key });
    return deleted.length;
  }
}
