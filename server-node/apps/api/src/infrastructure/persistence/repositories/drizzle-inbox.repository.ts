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
}
