import { and, asc, inArray, isNotNull, isNull, lt } from "drizzle-orm";
import type { DomainEvent } from "@/core/domain-event";
import type {
  OutboxMessage,
  OutboxRepository,
} from "@/application/ports/outbox";
import { currentTraceHeaders } from "@/infrastructure/telemetry/trace-context";
import type { DB } from "../client";
import { outboxMessages } from "../drizzle/schema";
import { OutboxMapper } from "../mappers/outbox.mapper";

export class DrizzleOutboxRepository implements OutboxRepository {
  constructor(private readonly db: DB) {}

  async add(
    aggregateType: string,
    events: readonly DomainEvent[],
    headers: Readonly<Record<string, string>> = {},
  ): Promise<void> {
    if (events.length === 0) return;

    // O contexto de trace ativo (a requisição que gerou o evento) vai junto: o relay publica
    // depois, fora da requisição, e usa este traceparent como pai. Headers explícitos ganham.
    const withTrace = { ...currentTraceHeaders(), ...headers };

    await this.db
      .insert(outboxMessages)
      .values(
        events.map((event) =>
          OutboxMapper.fromEvent(aggregateType, event, withTrace),
        ),
      );
  }

  async claimPending(limit: number): Promise<OutboxMessage[]> {
    // WHERE published_at IS NULL ORDER BY created_at: usa o índice parcial outbox_messages_pending_idx.
    const rows = await this.db
      .select()
      .from(outboxMessages)
      .where(isNull(outboxMessages.publishedAt))
      .orderBy(asc(outboxMessages.createdAt))
      .limit(limit)
      .for("update", { skipLocked: true });

    return rows.map((row) => OutboxMapper.toMessage(row));
  }

  async markPublished(
    ids: readonly string[],
    publishedAt: Date,
  ): Promise<void> {
    if (ids.length === 0) return;

    await this.db
      .update(outboxMessages)
      .set({ publishedAt: publishedAt.toISOString() })
      .where(
        and(
          inArray(outboxMessages.id, [...new Set(ids)]),
          isNull(outboxMessages.publishedAt), // mantém a data da primeira publicação
        ),
      );
  }

  async deletePublishedBefore(cutoff: Date, limit: number): Promise<number> {
    // Em lote (DELETE não aceita LIMIT): a subquery escolhe as linhas pelo índice parcial das
    // publicadas. SKIP LOCKED: o que outra transação estiver mexendo fica para o próximo lote.
    const batch = this.db
      .select({ id: outboxMessages.id })
      .from(outboxMessages)
      .where(
        and(
          isNotNull(outboxMessages.publishedAt),
          lt(outboxMessages.publishedAt, cutoff.toISOString()),
        ),
      )
      .limit(limit)
      .for("update", { skipLocked: true });

    const deleted = await this.db
      .delete(outboxMessages)
      .where(inArray(outboxMessages.id, batch))
      .returning({ id: outboxMessages.id });
    return deleted.length;
  }
}
