import { DomainError } from "@/core/error";

/** A mesma Idempotency-Key foi reusada para uma requisição diferente (ex.: outro cartão). */
export class IdempotencyKeyReusedError extends DomainError {
  readonly code = "idempotency_key_reused";
  readonly kind = "validation" as const; // 422
  constructor(readonly key: string) {
    super(`A Idempotency-Key "${key}" já foi usada com outra requisição`);
  }
}
