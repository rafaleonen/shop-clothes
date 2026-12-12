import { Headers } from "./topology";

/**
 * Uma mensagem recebida, já sem nada do amqplib. É o que cada consumer
 * (ex.: OrderPaidBestSellersConsumer) recebe: ele não conhece o RabbitMQ.
 */
export interface IncomingMessage {
  /** messageId = eventId do evento de domínio. Chave de idempotência. */
  readonly messageId: string;
  /** Nome do evento / routing key: "order.paid". */
  readonly routingKey: string;
  /** Id do agregado que gerou o evento (header aggregate-id). */
  readonly aggregateId: string;
  /** Corpo já desserializado (JSON). Cada consumer valida o formato (Zod). */
  readonly body: unknown;
  /** Headers da mensagem (traceparent, x-retry-count...). */
  readonly headers: Readonly<Record<string, unknown>>;
}

/** Um consumer: traduz a mensagem e chama o caso de uso. */
export interface MessageHandler {
  handle(message: IncomingMessage): Promise<void>;
}

/**
 * Mensagem que nunca vai ser processada com sucesso (formato errado, campo
 * faltando). Vai direto para a DLQ, sem gastar tentativas de retry.
 */
export class InvalidMessageError extends Error {
  constructor(message: string, options?: { cause: unknown }) {
    super(message, options);
    this.name = "InvalidMessageError";
  }
}

/**
 * Quantas vezes a mensagem já voltou do retry (header x-retry-count; 0 na primeira entrega).
 * Com o `maxRetries` do consumer, diz se esta é a última tentativa antes da DLQ.
 */
export function retryCountFromHeaders(headers: Readonly<Record<string, unknown>> | undefined): number {
  const raw = headers?.[Headers.RetryCount];
  return typeof raw === "number" && Number.isInteger(raw) && raw > 0 ? raw : 0;
}
