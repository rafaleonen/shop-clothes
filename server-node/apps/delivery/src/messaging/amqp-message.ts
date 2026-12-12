import type { ConsumeMessage, Options } from "amqplib";
import {
  InvalidMessageError,
  retryCountFromHeaders,
  type IncomingMessage,
} from "./incoming-message";
import { Headers } from "./topology";

// Funções puras de tradução entre o nosso formato e o do amqplib. Sem I/O: testadas em unit.

export const APP_ID = "delivery";

/** Uma mensagem a publicar (fato do delivery ou agendamento interno). */
export interface OutgoingMessage {
  /** UUID. Nos fatos é determinístico (fact-ids.ts): a api deduplica pela inbox. */
  messageId: string;
  /** Nome do fato (igual à routing key) ou do agendamento. */
  type: string;
  /** Id do pedido. */
  aggregateId: string;
  /** Hora do fato. */
  occurredAt: Date;
  payload: unknown;
  traceparent?: string | undefined;
}

export function toPublishOptions(message: OutgoingMessage): Options.Publish {
  return {
    messageId: message.messageId,
    type: message.type,
    // AMQP guarda timestamp em segundos.
    timestamp: Math.floor(message.occurredAt.getTime() / 1000),
    contentType: "application/json",
    persistent: true,
    appId: APP_ID,
    headers: {
      [Headers.AggregateId]: message.aggregateId,
      ...(message.traceparent !== undefined ? { [Headers.TraceParent]: message.traceparent } : {}),
    },
  };
}

export function toContent(message: OutgoingMessage): Buffer {
  return Buffer.from(JSON.stringify(message.payload));
}

/** Mensagem do amqplib → IncomingMessage. Sem messageId, aggregate-id ou JSON válido: lança InvalidMessageError. */
export function toIncomingMessage(msg: ConsumeMessage): IncomingMessage {
  const messageId: unknown = msg.properties.messageId;
  if (typeof messageId !== "string" || messageId === "") {
    throw new InvalidMessageError("mensagem sem messageId");
  }

  const headers = (msg.properties.headers ?? {}) as Record<string, unknown>;
  const aggregateId = headers[Headers.AggregateId];
  if (typeof aggregateId !== "string" || aggregateId === "") {
    throw new InvalidMessageError(`mensagem ${messageId} sem header ${Headers.AggregateId}`);
  }

  let body: unknown;
  try {
    body = JSON.parse(msg.content.toString("utf8"));
  } catch (cause) {
    throw new InvalidMessageError(`mensagem ${messageId} não é JSON`, { cause });
  }

  return { messageId, routingKey: originalRoutingKeyOf(msg), aggregateId, body, headers };
}

/**
 * Routing key com que a mensagem foi publicada. Depois do retry, `fields.routingKey` é o nome
 * da fila (dead-lettering da fila de atraso troca a key pela `x-dead-letter-routing-key`); por
 * isso a cópia do retry leva a original no header `x-original-routing-key`.
 */
export function originalRoutingKeyOf(msg: ConsumeMessage): string {
  const header: unknown = msg.properties.headers?.[Headers.OriginalRoutingKey];
  return typeof header === "string" && header !== "" ? header : msg.fields.routingKey;
}

export function retryCountOf(msg: ConsumeMessage): number {
  return retryCountFromHeaders(msg.properties.headers);
}

/** Cópia da mensagem para a fila de retry, com o contador incrementado e TTL. */
export function toRetryPublishOptions(msg: ConsumeMessage, delayMs: number): Options.Publish {
  const p = msg.properties;
  return {
    ...stringProp("messageId", p.messageId),
    ...stringProp("type", p.type),
    ...stringProp("contentType", p.contentType),
    ...stringProp("appId", p.appId),
    ...(typeof p.timestamp === "number" ? { timestamp: p.timestamp } : {}),
    persistent: true,
    expiration: String(delayMs),
    headers: { ...p.headers, [Headers.RetryCount]: retryCountOf(msg) + 1,
      [Headers.OriginalRoutingKey]: originalRoutingKeyOf(msg), },
  };
}

function stringProp<K extends string>(key: K, value: unknown): Partial<Record<K, string>> {
  return typeof value === "string" ? ({ [key]: value } as Record<K, string>) : {};
}

/** Erro do callback de confirm do amqplib (tipado como any) → Error. */
export function asError(err: unknown): Error {
  return err instanceof Error ? err : new Error("Broker recusou a mensagem", { cause: err });
}

export type FailureDecision =
  | { action: "retry"; attempt: number }
  | { action: "dead-letter"; reason: string };

/** Inválida → DLQ direto; transitório → retry até `maxRetries`; esgotou → DLQ. */
export function decideOnFailure(error: unknown, retriesSoFar: number, maxRetries: number): FailureDecision {
  if (error instanceof InvalidMessageError) return { action: "dead-letter", reason: "invalid_message" };
  if (retriesSoFar >= maxRetries) return { action: "dead-letter", reason: "max_retries_exceeded" };
  return { action: "retry", attempt: retriesSoFar + 1 };
}
