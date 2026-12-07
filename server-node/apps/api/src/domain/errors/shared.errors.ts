import { DomainError } from "@/core/error";

export class NotFoundError extends DomainError {
  readonly code = "NOT_FOUND";

  constructor(resource: string) {
    super(`${resource} not found.`);
  }
}

export class InvalidArgumentError extends DomainError {
  readonly code = "INVALID_ARGUMENT";

  constructor(
    message: string,
    readonly field?: string,
  ) {
    super(message);
  }
}
