import type {
  IdempotencyKeyRef,
  IdempotencyRecord,
  IdempotencyRepository,
} from "@/application/ports/idempotency";
import type { Rollbackable } from "@test/fakes/in-memory-unit-of-work";
import { deleteWhere } from "./delete-where";

/**
 * IdempotencyRepository em memória: a chave é (userId, scope, key); repetida → false, sem
 * alterar o registro original. Sem a espera do Postgres entre transações concorrentes (testada
 * no `*.int.spec.ts`). `Rollbackable`: num rollback da InMemoryUnitOfWork, o registro é desfeito.
 */
export class InMemoryIdempotencyRepository implements IdempotencyRepository, Rollbackable {
  private rows = new Map<string, IdempotencyRecord>();

  constructor(records: IdempotencyRecord[] = []) {
    for (const r of records) this.rows.set(keyOf(r), r);
  }

  /** Registros gravados, na ordem de registro, para asserções. */
  get items(): IdempotencyRecord[] {
    return [...this.rows.values()];
  }

  find(ref: IdempotencyKeyRef): Promise<IdempotencyRecord | null> {
    return Promise.resolve(this.rows.get(keyOf(ref)) ?? null);
  }

  register(record: IdempotencyRecord): Promise<boolean> {
    const key = keyOf(record);
    if (this.rows.has(key)) return Promise.resolve(false);

    this.rows.set(key, { ...record });
    return Promise.resolve(true);
  }

  deleteCreatedBefore(cutoff: Date, limit: number): Promise<number> {
    return Promise.resolve(deleteWhere(this.rows, limit, (r) => r.createdAt < cutoff));
  }

  snapshot(): () => void {
    const saved = new Map(this.rows);
    return () => {
      this.rows = saved;
    };
  }
}

const keyOf = (r: IdempotencyKeyRef) => `${r.userId}\u0000${r.scope}\u0000${r.key}`;
