import { pino } from "pino";
import type { DeliveryPublisher } from "@/delivery/delivery-publisher";
import type { OutgoingMessage } from "@/messaging/amqp-message";
import type { IncomingMessage } from "@/messaging/incoming-message";
import type { DeliveryRoutingKey } from "@/messaging/topology";
import type { Clock } from "@/shared/clock";

export const silentLogger = pino({ level: "silent" });

export const fixedClock = (iso = "2026-01-01T10:00:00.000Z"): Clock => ({ now: () => new Date(iso) });

export type PublishedCall =
  | { kind: "fact"; routingKey: DeliveryRoutingKey; message: OutgoingMessage }
  | { kind: "schedule"; delaySeconds: number; message: OutgoingMessage };

/** Grava as chamadas em ordem. `failOn` faz a chamada daquele tipo rejeitar (broker fora). */
export class FakeDeliveryPublisher implements DeliveryPublisher {
  readonly calls: PublishedCall[] = [];

  constructor(private readonly failOn?: PublishedCall["kind"]) {}

  publishFact(routingKey: DeliveryRoutingKey, message: OutgoingMessage): Promise<void> {
    if (this.failOn === "fact") return Promise.reject(new Error("broker fora"));
    this.calls.push({ kind: "fact", routingKey, message });
    return Promise.resolve();
  }

  scheduleDelivery(delaySeconds: number, message: OutgoingMessage): Promise<void> {
    if (this.failOn === "schedule") return Promise.reject(new Error("broker fora"));
    this.calls.push({ kind: "schedule", delaySeconds, message });
    return Promise.resolve();
  }
}

export function incoming(override: Partial<IncomingMessage> = {}): IncomingMessage {
  return {
    messageId: "0193a000-0000-7000-8000-0000000000e1",
    routingKey: "order.shipped",
    aggregateId: "0193a000-0000-7000-8000-0000000000aa",
    body: {},
    headers: {},
    ...override,
  };
}
