/** Item de `issues` no 400 de validação (`VALIDATION_ERROR`). */
export interface ApiIssue {
  field: string;
  message: string;
}

/**
 * Resposta de erro da API. Os erros de domínio trazem `code`, `message` e às vezes
 * `field`; os de validação do schema trazem `location` e `issues`.
 */
export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly field?: string;
  readonly issues?: ApiIssue[];

  constructor(
    status: number,
    body: { code?: string; message?: string; field?: string; issues?: ApiIssue[] },
  ) {
    super(body.message ?? `Erro ${status} na API`);
    this.name = "ApiError";
    this.status = status;
    this.code = body.code ?? "UNKNOWN_ERROR";
    this.field = body.field;
    this.issues = body.issues;
  }
}

export function isApiError(error: unknown): error is ApiError {
  return error instanceof ApiError;
}
