export type DomainErrorKind =
  "validation" | "not_found" | "conflict" | "invariant" | "unauthorized";

export abstract class DomainError extends Error {
  abstract readonly code: string;
  abstract readonly kind: DomainErrorKind;

  constructor(message: string, options?: { cause: unknown }) {
    super(message, options);
    this.name = new.target.name;
  }
}
