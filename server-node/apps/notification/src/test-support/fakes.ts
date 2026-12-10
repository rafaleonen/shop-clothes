import { pino } from "pino";
import type { Deduplicator } from "@/notifications/deduplicator";
import type { NotificationChannel, Notifier, SendResult } from "@/notifications/notifier";
import type { OrderMessage } from "@/notifications/order-messages";
import type { Recipient, RecipientDirectory } from "@/notifications/recipient-directory";
import type { IncomingMessage } from "@/messaging/incoming-message";

export const silentLogger = pino({ level: "silent" });

export const ORDER_ID = "0193a000-0000-7000-8000-0000000000aa";

export const ana: Recipient = {
  userId: "0193a000-0000-7000-8000-000000000001",
  name: "Ana",
  email: "ana@shop.local",
  phone: "5511900000001",
};

export interface SentNotification {
  recipient: Recipient;
  message: OrderMessage;
}

/** Grava os envios. `fail` faz o envio rejeitar (SMTP ou ntfy fora). */
export class FakeNotifier implements Notifier {
  readonly sent: SentNotification[] = [];
  fail = false;

  constructor(readonly channel: NotificationChannel = "email") {}

  send(recipient: Recipient, message: OrderMessage): Promise<SendResult> {
    if (this.fail) return Promise.reject(new Error(`${this.channel} fora`));
    this.sent.push({ recipient, message });
    return Promise.resolve("sent");
  }
}

export class InMemoryDeduplicator implements Deduplicator {
  readonly keys = new Set<string>();

  wasSent(key: string): Promise<boolean> {
    return Promise.resolve(this.keys.has(key));
  }

  markSent(key: string): Promise<void> {
    this.keys.add(key);
    return Promise.resolve();
  }
}

export class FakeRecipientDirectory implements RecipientDirectory {
  constructor(private readonly byOrder: Readonly<Record<string, Recipient>> = { [ORDER_ID]: ana }) {}

  findByOrderId(orderId: string): Promise<Recipient | null> {
    return Promise.resolve(this.byOrder[orderId] ?? null);
  }
}

export function incoming(override: Partial<IncomingMessage> = {}): IncomingMessage {
  return {
    messageId: "0193a000-0000-7000-8000-0000000000e1",
    routingKey: "order.paid",
    aggregateId: ORDER_ID,
    body: { userId: ana.userId, paidAt: "2026-01-01T10:00:00.000Z", paymentReference: "pay_1", items: [] },
    headers: {},
    ...override,
  };
}
