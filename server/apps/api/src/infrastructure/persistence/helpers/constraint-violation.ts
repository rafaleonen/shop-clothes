/** SQLSTATEs do Postgres que o código trata (constraints viram erro de domínio). */
export const PgErrorCode = {
  /** lock_not_available: estourou o `lock_timeout` esperando o lock de uma linha. */
  LockNotAvailable: "55P03",
  /** unique_violation: valor repetido numa coluna UNIQUE (slug, e-mail, SKU). */
  UniqueViolation: "23505",
  /** foreign_key_violation: a linha referenciada não existe (ou ainda é referenciada). */
  ForeignKeyViolation: "23503",
} as const;

export type PgErrorCode = (typeof PgErrorCode)[keyof typeof PgErrorCode];

/**
 * O erro do driver com o SQLSTATE `code`, procurando na cadeia de `cause`; senão, `null`.
 *
 * O Drizzle embrulha o erro do driver num `DrizzleQueryError`, com o erro original em `cause`.
 * O `pg` expõe `code` e `constraint` no `DatabaseError`; a checagem é estrutural para não
 * acoplar o helper ao driver.
 */
export function findPgError(
  error: unknown,
  code: PgErrorCode,
): { code: string; constraint?: unknown } | null {
  let current: unknown = error;
  const seen = new Set<unknown>(); // protege contra cadeia de cause circular

  while (
    typeof current === "object" &&
    current !== null &&
    !seen.has(current)
  ) {
    seen.add(current);
    const candidate = current as { code?: unknown; constraint?: unknown; cause?: unknown };
    if (candidate.code === code) {
      return { code, constraint: candidate.constraint };
    }
    current = candidate.cause;
  }
  return null;
}

/**
 * Se o erro (ou algum erro na cadeia de `cause`) for do SQLSTATE `code`, devolve o nome da
 * constraint violada (ex.: `categories_slug_key`); senão, `null`.
 */
export function getViolatedConstraint(
  error: unknown,
  code: PgErrorCode,
): string | null {
  const found = findPgError(error, code);
  return typeof found?.constraint === "string" ? found.constraint : null;
}

/** A query desistiu de esperar um lock (`lock_timeout`, 55P03). */
export function isLockTimeout(error: unknown): boolean {
  return findPgError(error, PgErrorCode.LockNotAvailable) !== null;
}

/** Constraint UNIQUE violada (23505), ou `null`. */
export function getUniqueViolationConstraint(error: unknown): string | null {
  return getViolatedConstraint(error, PgErrorCode.UniqueViolation);
}

/** FOREIGN KEY violada (23503), ou `null`. */
export function getForeignKeyViolationConstraint(
  error: unknown,
): string | null {
  return getViolatedConstraint(error, PgErrorCode.ForeignKeyViolation);
}
