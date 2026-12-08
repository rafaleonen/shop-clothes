import { randomUUID } from "node:crypto";

/**
 * Um fato que aconteceu no domínio. Nome sempre no passado: ConsultaCancelada.
 * Imutável: tudo readonly.
 */
export interface DomainEvent {
  /** ID único do evento. Vira o messageId no RabbitMQ e a chave do inbox. */
  readonly eventId: string;
  /** Nome estável do evento, usado como routing key e no outbox. */
  readonly name: string;
  /** ID do agregado que gerou o evento. */
  readonly aggregateId: string;
  readonly occurredAt: Date;
}

/**
 * Base opcional que preenche eventId e occurredAt.
 *
 * O `name` é declarado à mão em cada evento, e não com `this.constructor.name`,
 * porque minificadores e bundlers renomeiam classes. O nome vai para o banco
 * e para a fila, então precisa ser estável.
 */
export abstract class BaseDomainEvent implements DomainEvent {
  readonly eventId: string = randomUUID();
  readonly occurredAt: Date = new Date();
  abstract readonly name: string;

  protected constructor(readonly aggregateId: string) {}
}
