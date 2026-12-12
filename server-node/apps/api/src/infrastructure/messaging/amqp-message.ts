import type { ConsumeMessage, Options } from "amqplib";
import { left, right, type Either } from "@/core/either";
import type { OutboundMessage } from "@/application/ports/event-publisher";
import {
  InvalidMessageError,
  retryCountFromHeaders,
  type IncomingMessage,
} from "./incoming-message";
import { Exchanges, Headers } from "./topology";

// Funções puras de tradução entre o nosso formato e o do amqplib. Sem I/O:
// testadas em unit, e o publisher/consumer só as chamam.

const APP_ID = "api";

export interface PublishArgs {
  exchange: string;
  routingKey: string;
  content: Buffer;
  options: Options.Publish;
}

/** OutboundMessage → argumentos do channel.publish. */
export function toPublishArgs(message: OutboundMessage): PublishArgs {
  return {
    exchange: Exchanges.Orders,
    routingKey: message.routingKey,
    content: Buffer.from(JSON.stringify(message.payload)),
    options: {
      messageId: message.messageId,
      type: message.routingKey,
      // AMQP guarda timestamp em segundos.
      timestamp: Math.floor(message.occurredAt.getTime() / 1000),
      contentType: "application/json",
      persistent: true, // sobrevive a restart do broker (fila durable + mensagem persistente)
      appId: APP_ID,
      headers: {
        ...message.headers,
        [Headers.AggregateId]: message.aggregateId,
      },
    },
  };
}

/** Mensagem do amqplib → IncomingMessage. Sem messageId, aggregate-id ou JSON válido: inválida. */
export function toIncomingMessage(
  msg: ConsumeMessage,
): Either<InvalidMessageError, IncomingMessage> {
  const messageId: unknown = msg.properties.messageId;
  if (typeof messageId !== "string" || messageId === "") {
    return left(new InvalidMessageError("mensagem sem messageId"));
  }

  const headers = (msg.properties.headers ?? {}) as Record<string, unknown>;
  const aggregateId = headers[Headers.AggregateId];
  if (typeof aggregateId !== "string" || aggregateId === "") {
    return left(
      new InvalidMessageError(
        `mensagem ${messageId} sem header ${Headers.AggregateId}`,
      ),
    );
  }

  let body: unknown;
  try {
    body = JSON.parse(msg.content.toString("utf8"));
  } catch (cause) {
    return left(
      new InvalidMessageError(`mensagem ${messageId} não é JSON`, { cause }),
    );
  }

  return right({
    messageId,
    routingKey: originalRoutingKeyOf(msg),
    aggregateId,
    body,
    headers,
  });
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

/** Quantas vezes esta mensagem já voltou do retry (0 na primeira entrega). */
export function retryCountOf(msg: ConsumeMessage): number {
  return retryCountFromHeaders(msg.properties.headers);
}

/** Cópia da mensagem para a fila de retry, com o contador incrementado e TTL. */
export function toRetryPublishOptions(
  msg: ConsumeMessage,
  delayMs: number,
): Options.Publish {
  const p = msg.properties;
  return {
    // Só copia o que veio: com exactOptionalPropertyTypes, undefined explícito não vale.
    ...stringProp("messageId", p.messageId),
    ...stringProp("type", p.type),
    ...stringProp("contentType", p.contentType),
    ...stringProp("appId", p.appId),
    ...(typeof p.timestamp === "number" ? { timestamp: p.timestamp } : {}),
    persistent: true,
    // TTL por mensagem: ao expirar, a fila de retry devolve para a fila principal.
    expiration: String(delayMs),
    headers: {
      ...p.headers,
      [Headers.RetryCount]: retryCountOf(msg) + 1,
      [Headers.OriginalRoutingKey]: originalRoutingKeyOf(msg),
    },
  };
}

function stringProp<K extends string>(
  key: K,
  value: unknown,
): Partial<Record<K, string>> {
  return typeof value === "string"
    ? ({ [key]: value } as Record<K, string>)
    : {};
}

/** Erro do callback de confirm do amqplib (tipado como any) → Error. */
export function asError(err: unknown): Error {
  return err instanceof Error
    ? err
    : new Error("Broker recusou a mensagem", { cause: err });
}

export type FailureDecision =
  | { action: "retry"; attempt: number }
  | { action: "dead-letter"; reason: string };

/**
 * O que fazer quando o processamento falha:
 * - mensagem inválida → DLQ direto (tentar de novo não vai mudar nada);
 * - erro transitório (Redis fora, timeout) → retry, até `maxRetries`;
 * - esgotou as tentativas → DLQ.
 */
export function decideOnFailure(
  error: unknown,
  retriesSoFar: number,
  maxRetries: number,
): FailureDecision {
  if (error instanceof InvalidMessageError) {
    return { action: "dead-letter", reason: "invalid_message" };
  }
  if (retriesSoFar >= maxRetries) {
    return { action: "dead-letter", reason: "max_retries_exceeded" };
  }
  return { action: "retry", attempt: retriesSoFar + 1 };
}
