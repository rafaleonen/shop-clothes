import type {
  InboxMessage,
  InboxRepository,
} from "@/application/ports/inbox";
import type { Rollbackable } from "@test/fakes/in-memory-unit-of-work";
import { deleteWhere } from "./delete-where";

/**
 * InboxRepository em memória, com o mesmo comportamento do Drizzle: a chave é
 * (messageId, consumer); repetida → false, sem alterar o registro original.
 * `Rollbackable`: num rollback da InMemoryUnitOfWork, o registro é desfeito, como no banco
 * (é o que permite a próxima entrega processar de novo).
 */
export class InMemoryInboxRepository implements InboxRepository, Rollbackable {
  private rows = new Map<string, InboxMessage>();

  constructor(messages: InboxMessage[] = []) {
    for (const m of messages) this.rows.set(keyOf(m), m);
  }

  /** Mensagens registradas, na ordem de registro, para asserções. */
  get items(): InboxMessage[] {
    return [...this.rows.values()];
  }

  register(message: InboxMessage): Promise<boolean> {
    const key = keyOf(message);
    if (this.rows.has(key)) return Promise.resolve(false);

    this.rows.set(key, { ...message });
    return Promise.resolve(true);
  }

  deleteProcessedBefore(cutoff: Date, limit: number): Promise<number> {
    return Promise.resolve(deleteWhere(this.rows, limit, (m) => m.processedAt < cutoff));
  }

  snapshot(): () => void {
    const saved = new Map(this.rows);
    return () => {
      this.rows = saved;
    };
  }
}

// Separador que não aparece num UUID nem no nome de uma fila.
const keyOf = (m: InboxMessage) => `${m.messageId}\u0000${m.consumer}`;
