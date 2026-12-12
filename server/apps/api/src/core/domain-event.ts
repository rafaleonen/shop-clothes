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
  /** Dados do evento, só primitivos serializáveis: vai como jsonb para o outbox e como corpo da mensagem. */
  readonly payload: unknown;
}

/**
 * Base opcional que preenche o eventId.
 *
 * O `occurredAt` vem de fora (o mesmo `now` que o método do agregado recebeu),
 * nunca `new Date()` aqui dentro: assim o evento é determinístico nos testes e
 * a data do evento é a mesma gravada no agregado.
 *
 * O `name` é declarado à mão em cada evento, e não com `this.constructor.name`,
 * porque minificadores e bundlers renomeiam classes. O nome vai para o banco
 * e para a fila, então precisa ser estável.
 */
export abstract class BaseDomainEvent implements DomainEvent {
  readonly eventId: string = randomUUID();
  abstract readonly name: string;
  abstract readonly payload: unknown;

  protected constructor(
    readonly aggregateId: string,
    readonly occurredAt: Date,
  ) {}
}
