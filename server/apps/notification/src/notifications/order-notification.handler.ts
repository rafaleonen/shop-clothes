import type { Logger } from "@/shared/logger";
import {
  InvalidMessageError,
  traceparentOf,
  type IncomingMessage,
  type MessageHandler,
} from "@/messaging/incoming-message";
import { isOrderRoutingKey } from "@/messaging/topology";
import { dedupKey, type Deduplicator } from "./deduplicator";
import type { Notifier } from "./notifier";
import { buildOrderMessage } from "./order-messages";
import type { RecipientDirectory } from "./recipient-directory";

export interface OrderNotificationHandlerDeps {
  notifier: Notifier;
  recipients: RecipientDirectory;
  dedup: Deduplicator;
  logger: Logger;
}

/**
 * `order.*` → notificação ao dono do pedido, num canal (uma instância por fila:
 * `notification.email` e `notification.push`).
 *
 * 1. já enviado neste canal (Redis)? ack sem reenviar;
 * 2. busca o destinatário no Postgres (orders JOIN users), só leitura;
 * 3. monta o texto e envia;
 * 4. marca como enviado, só depois do envio. Um crash entre 3 e 4 reenvia a notificação
 *    (at-least-once): melhor duplicar um aviso que perdê-lo.
 */
export class OrderNotificationHandler implements MessageHandler {
  constructor(private readonly deps: OrderNotificationHandlerDeps) {}

  async handle(message: IncomingMessage): Promise<void> {
    const { notifier, recipients, dedup } = this.deps;
    const { routingKey, aggregateId: orderId, messageId } = message;
    const log = this.deps.logger.child({
      channel: notifier.channel,
      orderId,
      traceparent: traceparentOf(message.headers),
    });

    if (!isOrderRoutingKey(routingKey)) {
      throw new InvalidMessageError(`routing key inesperada: ${routingKey}`);
    }

    const key = dedupKey(notifier.channel, messageId);
    if (await dedup.wasSent(key)) {
      log.info({ routingKey }, "notification.duplicate_ignored");
      return;
    }

    const recipient = await recipients.findByOrderId(orderId);
    if (recipient === null) {
      // O outbox grava o evento na mesma transação do pedido: se ele não existe, a mensagem é inválida.
      throw new InvalidMessageError(`pedido ${orderId} não encontrado`);
    }

    const result = await notifier.send(recipient, buildOrderMessage(routingKey, message.body, recipient, orderId));
    await dedup.markSent(key);

    log.info({ routingKey, userId: recipient.userId, result }, result === "sent" ? "notification.sent" : "notification.skipped");
  }
}
