import { lt, sql } from "drizzle-orm";
import type {
  InboxMessage,
  InboxRepository,
} from "@/application/ports/inbox";
import type { DB } from "../client";
import { inboxMessages } from "../drizzle/schema";
import { InboxMapper } from "../mappers/inbox.mapper";

export class DrizzleInboxRepository implements InboxRepository {
  constructor(private readonly db: DB) {}

  async register(message: InboxMessage): Promise<boolean> {
    // ON CONFLICT DO NOTHING não lança nem aborta a transação; o RETURNING vazio indica duplicata.
    const inserted = await this.db
      .insert(inboxMessages)
      .values(InboxMapper.toPersistence(message))
      .onConflictDoNothing({
        target: [inboxMessages.messageId, inboxMessages.consumer],
      })
      .returning({ messageId: inboxMessages.messageId });

    return inserted.length > 0;
  }

  async deleteProcessedBefore(cutoff: Date, limit: number): Promise<number> {
    // PK composta: o lote é escolhido pela tupla (message_id, consumer), pelo índice em processed_at.
    const batch = this.db
      .select({ messageId: inboxMessages.messageId, consumer: inboxMessages.consumer })
      .from(inboxMessages)
      .where(lt(inboxMessages.processedAt, cutoff.toISOString()))
      .limit(limit)
      .for("update", { skipLocked: true });

    const deleted = await this.db
      .delete(inboxMessages)
      .where(sql`(${inboxMessages.messageId}, ${inboxMessages.consumer}) IN (${batch})`)
      .returning({ messageId: inboxMessages.messageId });
    return deleted.length;
  }
}
