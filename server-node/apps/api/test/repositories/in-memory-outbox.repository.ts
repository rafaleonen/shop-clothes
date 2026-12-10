import type { DomainEvent } from "@/core/domain-event";
import type {
  OutboxMessage,
  OutboxRepository,
} from "@/application/ports/outbox";
import type { Rollbackable } from "@test/fakes/in-memory-unit-of-work";
import { deleteWhere } from "./delete-where";

/**
 * OutboxRepository em memória, com o mesmo comportamento do Drizzle:
 * - `add` grava pendentes com `createdAt = occurredAt`; id repetido lança (PK duplicada);
 * - `claimPending` devolve as pendentes mais antigas (até `limit`). **Não trava**: não há
 *   relays concorrentes nos testes de unidade; o SKIP LOCKED é coberto pela integração;
 * - `markPublished` não altera quem já foi publicado.
 * - `Rollbackable`: num rollback da InMemoryUnitOfWork, `add` e `markPublished` são desfeitos.
 * As mensagens são objetos imutáveis (readonly): podem ser devolvidas sem cópia.
 */
export class InMemoryOutboxRepository
  implements OutboxRepository, Rollbackable
{
  private rows = new Map<string, OutboxMessage>();

  constructor(messages: OutboxMessage[] = []) {
    for (const m of messages) this.rows.set(m.id, m);
  }

  /** Tudo o que foi gravado, na ordem de gravação, para asserções. */
  get items(): OutboxMessage[] {
    return [...this.rows.values()];
  }

  deletePublishedBefore(cutoff: Date, limit: number): Promise<number> {
    return Promise.resolve(
      deleteWhere(this.rows, limit, (m) => m.publishedAt !== null && m.publishedAt < cutoff),
    );
  }

  snapshot(): () => void {
    const saved = new Map(this.rows);
    return () => {
      this.rows = saved;
    };
  }

  add(
    aggregateType: string,
    events: readonly DomainEvent[],
    headers: Readonly<Record<string, string>> = {},
  ): Promise<void> {
    // Confere tudo antes de gravar: no banco, um INSERT com várias linhas é tudo ou nada.
    for (const event of events) {
      if (this.rows.has(event.eventId)) {
        throw new Error(
          `Evento ${event.eventId} já está no outbox (PK duplicada)`,
        );
      }
    }
    for (const event of events) {
      this.rows.set(event.eventId, {
        id: event.eventId,
        aggregateType,
        aggregateId: event.aggregateId,
        type: event.name,
        // Como o jsonb: o que volta é o JSON, não a referência do evento.
        payload: JSON.parse(JSON.stringify(event.payload)) as unknown,
        headers: { ...headers },
        createdAt: event.occurredAt,
        publishedAt: null,
      });
    }
    return Promise.resolve();
  }

  claimPending(limit: number): Promise<OutboxMessage[]> {
    return Promise.resolve(
      this.items
        .filter((m) => m.publishedAt === null)
        .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime())
        .slice(0, limit),
    );
  }

  markPublished(ids: readonly string[], publishedAt: Date): Promise<void> {
    for (const id of ids) {
      const row = this.rows.get(id);
      // Como o UPDATE ... WHERE id IN (...) AND published_at IS NULL.
      if (row?.publishedAt === null) {
        this.rows.set(id, { ...row, publishedAt });
      }
    }
    return Promise.resolve();
  }
}
