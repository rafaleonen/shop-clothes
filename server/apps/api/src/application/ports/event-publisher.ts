/**
 * Publica eventos de integração no broker.
 *
 * Quem chama é o relay do outbox: ele lê outbox_messages, publica e só marca
 * published_at depois que `publish` resolve. Por isso `publish` só resolve com a
 * CONFIRMAÇÃO do broker (a mensagem foi gravada), não quando sai do processo.
 */

export interface OutboundMessage {
  /** eventId do evento de domínio: vira o messageId (chave do inbox / dedupe). */
  readonly messageId: string;
  /** Nome do evento, que é a routing key: "order.paid". */
  readonly routingKey: string;
  readonly aggregateId: string;
  readonly occurredAt: Date;
  /** O `payload` do evento (primitivos serializáveis). */
  readonly payload: unknown;
  /** Headers extras (ex.: traceparent, gravado no outbox junto com o evento). */
  readonly headers?: Readonly<Record<string, string>>;
}

export interface EventPublisher {
  publish(message: OutboundMessage): Promise<void>;
}
