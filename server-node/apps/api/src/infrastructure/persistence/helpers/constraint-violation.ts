/** SQLSTATEs do Postgres para violação de constraint que viram erro de domínio. */
export const PgErrorCode = {
  /** unique_violation: valor repetido numa coluna UNIQUE (slug, e-mail, SKU). */
  UniqueViolation: "23505",
  /** foreign_key_violation: a linha referenciada não existe (ou ainda é referenciada). */
  ForeignKeyViolation: "23503",
} as const;

export type PgErrorCode = (typeof PgErrorCode)[keyof typeof PgErrorCode];

/**
 * Se o erro (ou algum erro na cadeia de `cause`) for do SQLSTATE `code`, devolve o nome da
 * constraint violada (ex.: `categories_slug_key`); senão, `null`.
 *
 * O Drizzle embrulha o erro do driver num `DrizzleQueryError`, com o erro original em `cause`.
 * O postgres.js expõe `code` e `constraint_name` no `PostgresError`; a checagem é estrutural
 * para não acoplar o helper ao driver.
 */
export function getViolatedConstraint(
  error: unknown,
  code: PgErrorCode,
): string | null {
  let current: unknown = error;
  const seen = new Set<unknown>(); // protege contra cadeia de cause circular

  while (
    typeof current === "object" &&
    current !== null &&
    !seen.has(current)
  ) {
    seen.add(current);
    const {
      code: currentCode,
      constraint_name,
      cause,
    } = current as {
      code?: unknown;
      constraint_name?: unknown;
      cause?: unknown;
    };
    if (currentCode === code && typeof constraint_name === "string") {
      return constraint_name;
    }
    current = cause;
  }
  return null;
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
