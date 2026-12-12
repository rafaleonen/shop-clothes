import type { DomainEvent } from "@/core/domain-event";

/** Uma linha de outbox_messages: um evento esperando (ou já tendo passado) pela publicação. */
export interface OutboxMessage {
  /** eventId do evento de domínio: vira o messageId no RabbitMQ. */
  readonly id: string;
  /** Agregado que gerou o evento ("order"). */
  readonly aggregateType: string;
  readonly aggregateId: string;
  /** Nome do evento = routing key ("order.paid"). */
  readonly type: string;
  /** O `payload` do evento, como foi gravado no jsonb. */
  readonly payload: unknown;
  /** Headers da mensagem (ex.: traceparent). */
  readonly headers: Readonly<Record<string, string>>;
  /** Quando o evento aconteceu (`occurredAt`); define a ordem de publicação. */
  readonly createdAt: Date;
  /** null enquanto o relay não recebeu a confirmação do broker. */
  readonly publishedAt: Date | null;
}

/**
 * Transactional outbox: os eventos são gravados na MESMA transação do agregado que os gerou,
 * e um relay publica depois. Sem isso, um commit sem publicação (ou o contrário) perde ou
 * inventa eventos. Garantia: at-least-once (os consumers deduplicam pelo id).
 */
export interface OutboxRepository {
  /**
   * Grava os eventos (normalmente `aggregate.pullEvents()`) como pendentes. Use dentro da
   * UnitOfWork, junto com o create/update do agregado. Lista vazia não vai ao banco.
   * Id repetido (o mesmo evento gravado duas vezes) lança: é bug.
   */
  add(
    aggregateType: string,
    events: readonly DomainEvent[],
    headers?: Readonly<Record<string, string>>,
  ): Promise<void>;
  /**
   * Relay: até `limit` pendentes, das mais antigas para as mais novas, travadas com
   * `FOR UPDATE SKIP LOCKED` (outro relay rodando em paralelo pula as travadas em vez de esperar
   * ou publicar em dobro). **Precisa rodar dentro de uma UnitOfWork**: fora dela a trava acaba
   * junto com a query. O relay publica e chama markPublished na mesma unidade; é a exceção
   * consciente à regra de não fazer I/O externo dentro do `run`.
   */
  claimPending(limit: number): Promise<OutboxMessage[]>;
  /** Marca como publicadas (depois do confirm do broker). Ids já publicados não mudam. */
  markPublished(ids: readonly string[], publishedAt: Date): Promise<void>;
  /**
   * Retenção: apaga até `limit` mensagens **publicadas** antes de `cutoff` e devolve quantas.
   * Pendentes nunca são apagadas, por mais antigas que sejam.
   */
  deletePublishedBefore(cutoff: Date, limit: number): Promise<number>;
}
