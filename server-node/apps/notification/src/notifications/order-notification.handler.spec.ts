import { describe, expect, it } from "vitest";
import { InvalidMessageError } from "@/messaging/incoming-message";
import {
  ana,
  FakeNotifier,
  FakeRecipientDirectory,
  incoming,
  InMemoryDeduplicator,
  silentLogger,
} from "@/test-support/fakes";
import { dedupKey } from "./deduplicator";
import { OrderNotificationHandler } from "./order-notification.handler";

function setup(channel: "email" | "push" = "email") {
  const notifier = new FakeNotifier(channel);
  const dedup = new InMemoryDeduplicator();
  const handler = new OrderNotificationHandler({
    notifier,
    dedup,
    recipients: new FakeRecipientDirectory(),
    logger: silentLogger,
  });
  return { notifier, dedup, handler };
}

describe("OrderNotificationHandler", () => {
  it("envia ao dono do pedido e marca como enviado no canal", async () => {
    const { notifier, dedup, handler } = setup("push");
    const message = incoming();

    await handler.handle(message);

    expect(notifier.sent).toHaveLength(1);
    expect(notifier.sent[0]!.recipient).toEqual(ana);
    expect(notifier.sent[0]!.message.title).toContain("Pagamento aprovado");
    expect(dedup.keys).toEqual(new Set([dedupKey("push", message.messageId)]));
  });

  it("mensagem repetida (mesmo messageId) não reenvia", async () => {
    const { notifier, handler } = setup();

    await handler.handle(incoming());
    await handler.handle(incoming());

    expect(notifier.sent).toHaveLength(1);
  });

  it("a marca é por canal: o push não é bloqueado pelo e-mail já enviado", async () => {
    const { dedup, handler } = setup("push");
    dedup.keys.add(dedupKey("email", incoming().messageId));

    await handler.handle(incoming());

    expect(dedup.keys.has(dedupKey("push", incoming().messageId))).toBe(true);
  });

  it("falha no envio: propaga (retry) e não marca", async () => {
    const { notifier, dedup, handler } = setup();
    notifier.fail = true;

    await expect(handler.handle(incoming())).rejects.toThrow("email fora");
    expect(dedup.keys.size).toBe(0);
  });

  it("routing key fora de order.* → InvalidMessageError", async () => {
    const { handler } = setup();
    await expect(handler.handle(incoming({ routingKey: "delivery.shipped" }))).rejects.toBeInstanceOf(
      InvalidMessageError,
    );
  });

  it("pedido inexistente → InvalidMessageError, sem envio", async () => {
    const { notifier, handler } = setup();
    await expect(
      handler.handle(incoming({ aggregateId: "0193a000-0000-7000-8000-0000000000ff" })),
    ).rejects.toBeInstanceOf(InvalidMessageError);
    expect(notifier.sent).toHaveLength(0);
  });
});
