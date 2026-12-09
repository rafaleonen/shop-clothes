import type { InboxMessage } from "@/application/ports/inbox";
import type { inboxMessages } from "../drizzle/schema";

type NewInboxRow = typeof inboxMessages.$inferInsert;

/** Só escrita: a inbox nunca é lida de volta, só consultada pelo conflito da PK. */
export const InboxMapper = {
  toPersistence(message: InboxMessage): NewInboxRow {
    return {
      messageId: message.messageId,
      consumer: message.consumer,
      processedAt: message.processedAt.toISOString(),
    };
  },
};
