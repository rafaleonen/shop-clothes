import { Headers } from "./topology";

/** Uma mensagem recebida, já sem nada do amqplib. É o que cada handler recebe. */
export interface IncomingMessage {
  /** Chave de idempotência (eventId). */
  readonly messageId: string;
  readonly routingKey: string;
  /** Id do pedido (header aggregate-id). */
  readonly aggregateId: string;
  /** Corpo já desserializado (JSON). */
  readonly body: unknown;
  readonly headers: Readonly<Record<string, unknown>>;
}

export interface MessageHandler {
  handle(message: IncomingMessage): Promise<void>;
}

/** Mensagem que nunca vai ser processada com sucesso: vai direto para a DLQ, sem retry. */
export class InvalidMessageError extends Error {
  constructor(message: string, options?: { cause: unknown }) {
    super(message, options);
    this.name = "InvalidMessageError";
  }
}

export function retryCountFromHeaders(headers: Readonly<Record<string, unknown>> | undefined): number {
  const raw = headers?.[Headers.RetryCount];
  return typeof raw === "number" && Number.isInteger(raw) && raw > 0 ? raw : 0;
}

/** O traceparent da mensagem recebida, para seguir nas que ela gerar. */
export function traceparentOf(headers: Readonly<Record<string, unknown>>): string | undefined {
  const value = headers[Headers.TraceParent];
  return typeof value === "string" && value !== "" ? value : undefined;
}
