import type { DomainEvent } from "./domain-event";
import { Entity } from "./entity";

/**
 * Aggregate root: a entidade que é a porta de entrada do agregado.
 * Ela registra os eventos que acontecem dentro dele.
 *
 * Fluxo:
 *   1. um método de negócio chama this.addEvent(...)
 *   2. o use case salva o agregado
 *   3. o use case chama pullEvents() e grava os eventos no outbox,
 *      na mesma transação
 */
export abstract class AggregateRoot<Props, Id = string> extends Entity<
  Props,
  Id
> {
  private _domainEvents: DomainEvent[] = [];

  /** protected: só o próprio agregado decide quando um evento aconteceu. */
  protected addEvent(event: DomainEvent): void {
    this._domainEvents.push(event);
  }

  /** Leitura sem remover (útil em testes). */
  get domainEvents(): readonly DomainEvent[] {
    return [...this._domainEvents];
  }

  /** Retorna os eventos e limpa a lista, para não publicar duas vezes. */
  pullEvents(): DomainEvent[] {
    const events = this._domainEvents;
    this._domainEvents = [];
    return events;
  }
}
