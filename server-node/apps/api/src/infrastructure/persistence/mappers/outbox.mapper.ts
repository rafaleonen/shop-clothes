import type { DomainEvent } from "@/core/domain-event";
import type { OutboxMessage } from "@/application/ports/outbox";
import type { outboxMessages } from "../drizzle/schema";

type OutboxRow = typeof outboxMessages.$inferSelect;
type NewOutboxRow = typeof outboxMessages.$inferInsert;

export const OutboxMapper = {
  /**
   * `created_at` recebe o `occurredAt` do evento (e não o default now() do banco): é a data que o
   * relay manda na mensagem, e a mesma que o agregado gravou. `published_at` fica nulo.
   */
  fromEvent(
    aggregateType: string,
    event: DomainEvent,
    headers: Readonly<Record<string, string>>,
  ): NewOutboxRow {
    return {
      id: event.eventId,
      aggregateType,
      aggregateId: event.aggregateId,
      type: event.name,
      payload: event.payload,
      headers,
      createdAt: event.occurredAt.toISOString(),
      publishedAt: null,
    };
  },

  toMessage(row: OutboxRow): OutboxMessage {
    return {
      id: row.id,
      aggregateType: row.aggregateType,
      aggregateId: row.aggregateId,
      type: row.type,
      payload: row.payload,
      headers: toHeaders(row.headers),
      createdAt: new Date(row.createdAt),
      publishedAt: row.publishedAt === null ? null : new Date(row.publishedAt),
    };
  },
};

/**
 * jsonb chega como `unknown`. Só esta aplicação grava a coluna, sempre com strings; o filtro é
 * para o tipo bater sem cast (um valor que não é string seria descartado, não repassado ao broker).
 */
function toHeaders(value: unknown): Record<string, string> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return {};
  }
  return Object.fromEntries(
    Object.entries(value).filter(
      (entry): entry is [string, string] => typeof entry[1] === "string",
    ),
  );
}
