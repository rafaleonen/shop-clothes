export type IdempotencyScope = "payments" | "refunds";

export interface IdempotencyEntry {
  /** Corpo da primeira requisição com a chave (JSON normalizado pelo schema). */
  fingerprint: string;
  /** Recurso criado com a chave; `null` enquanto só houve 503. */
  resourceId: string | null;
  /** Tentativas com a chave que responderam 503 (regra do final `0003`). */
  failedAttempts: number;
}

export type IdempotencyLookup =
  | { kind: "new" }
  | { kind: "conflict" }
  | { kind: "replay"; resourceId: string }
  | { kind: "retry"; failedAttempts: number };

/** `Idempotency-Key` por endpoint, em memória. */
export class InMemoryIdempotencyStore {
  private readonly entries = new Map<string, IdempotencyEntry>();

  lookup(scope: IdempotencyScope, key: string, fingerprint: string): IdempotencyLookup {
    const entry = this.entries.get(this.id(scope, key));
    if (!entry) return { kind: "new" };
    if (entry.fingerprint !== fingerprint) return { kind: "conflict" };
    if (entry.resourceId !== null) return { kind: "replay", resourceId: entry.resourceId };
    return { kind: "retry", failedAttempts: entry.failedAttempts };
  }

  recordFailure(scope: IdempotencyScope, key: string, fingerprint: string): void {
    const id = this.id(scope, key);
    const entry = this.entries.get(id);
    this.entries.set(id, {
      fingerprint,
      resourceId: null,
      failedAttempts: (entry?.failedAttempts ?? 0) + 1,
    });
  }

  recordResource(scope: IdempotencyScope, key: string, fingerprint: string, resourceId: string): void {
    const id = this.id(scope, key);
    const failedAttempts = this.entries.get(id)?.failedAttempts ?? 0;
    this.entries.set(id, { fingerprint, resourceId, failedAttempts });
  }

  private id(scope: IdempotencyScope, key: string): string {
    return `${scope}:${key}`;
  }
}
