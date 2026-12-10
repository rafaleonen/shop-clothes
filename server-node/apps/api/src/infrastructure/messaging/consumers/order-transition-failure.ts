import type { DomainError } from "@/core/error";
import { PaymentRequestRejectedError } from "@/application/errors/payment-gateway.errors";
import {
  InvalidOrderTransitionError,
  OrderVersionConflictError,
} from "@/domain/errors/order.errors";
import { InvalidMessageError, type IncomingMessage } from "../incoming-message";

export interface TransitionFailurePolicy {
  /**
   * Transição inválida é transitória? Sim só onde os fatos podem chegar fora de ordem (um
   * `delivery.delivered` processado antes do `delivery.shipped` que está no retry): tentar de
   * novo mais tarde resolve. No resto, é definitiva.
   */
  retryInvalidTransition?: boolean;
}

/**
 * Decide o destino da mensagem quando a transição do pedido devolve `left`. Sempre lança:
 * - `OrderVersionConflictError` (outro consumer gravou o pedido antes) → Error → retry;
 * - o resto (pedido inexistente, transição inválida, estoque incoerente) → InvalidMessageError →
 *   DLQ: repetir não muda nada, precisa de alguém olhando.
 */
export function failOnTransitionError(
  message: IncomingMessage,
  error: DomainError,
  policy: TransitionFailurePolicy = {},
): never {
  const description = `${message.routingKey} do pedido ${message.aggregateId}: ${error.message}`;
  const transient =
    error instanceof OrderVersionConflictError ||
    (policy.retryInvalidTransition === true && error instanceof InvalidOrderTransitionError);

  if (transient) throw new Error(`Transição adiada, ${description}`, { cause: error });
  throw new InvalidMessageError(`Transição recusada, ${description}`, { cause: error });
}

/** O gateway recusou a requisição em si (4xx): repetir não resolve → DLQ. O resto sobe igual. */
export function rethrowGatewayError(message: IncomingMessage, error: unknown): never {
  if (error instanceof PaymentRequestRejectedError) {
    throw new InvalidMessageError(
      `${message.routingKey} do pedido ${message.aggregateId}: ${error.message}`,
      { cause: error },
    );
  }
  throw error;
}

/** Zod falhou: payload fora do contrato (publisher com bug) → DLQ. */
export function invalidPayload(message: IncomingMessage, cause: unknown): InvalidMessageError {
  return new InvalidMessageError(
    `${message.routingKey} inválido (messageId ${message.messageId})`,
    { cause },
  );
}
