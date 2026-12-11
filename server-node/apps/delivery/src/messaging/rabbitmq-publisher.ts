import type { ChannelModel, ConfirmChannel, Options } from "amqplib";
import type { DeliveryPublisher } from "@/delivery/delivery-publisher";
import { asError, toContent, toPublishOptions, type OutgoingMessage } from "./amqp-message";
import type { RabbitMqParticipant } from "./rabbitmq-connection";
import {
  assertExchanges,
  assertQueueTopology,
  assertWaitQueue,
  deliverQueue,
  Exchanges,
  waitQueueOf,
  type DeliveryRoutingKey,
} from "./topology";

/**
 * Publica com publisher confirms: cada método só resolve quando o broker gravou a mensagem.
 * Os handlers só dão ack depois disso, então um crash no meio reentrega a mensagem (`order.shipped`
 * ou o agendamento).
 *
 * O `setup` declara as filas de espera e a `delivery.deliver` antes de qualquer envio: uma
 * mensagem que expira numa espera sem a fila de destino seria descartada pelo broker.
 */
export class RabbitMqDeliveryPublisher implements DeliveryPublisher, RabbitMqParticipant {
  private channel: ConfirmChannel | null = null;

  constructor(private readonly waitBucketsSeconds: readonly number[]) {}

  async setup(model: ChannelModel): Promise<void> {
    const channel = await model.createConfirmChannel();
    await assertExchanges(channel);
    await assertQueueTopology(channel, deliverQueue);
    for (const seconds of this.waitBucketsSeconds) {
      await assertWaitQueue(channel, seconds);
    }
    channel.on("close", () => {
      if (this.channel === channel) this.channel = null;
    });
    this.channel = channel;
  }

  publishFact(routingKey: DeliveryRoutingKey, message: OutgoingMessage): Promise<void> {
    return this.confirm((channel, done) =>
      channel.publish(Exchanges.Delivery, routingKey, toContent(message), this.options(message), done),
    );
  }

  scheduleDelivery(delaySeconds: number, message: OutgoingMessage): Promise<void> {
    if (!this.waitBucketsSeconds.includes(delaySeconds)) {
      throw new RangeError(`Não há fila de espera de ${delaySeconds} s`);
    }
    return this.confirm((channel, done) =>
      channel.sendToQueue(waitQueueOf(delaySeconds), toContent(message), this.options(message), done),
    );
  }

  private options(message: OutgoingMessage): Options.Publish {
    return toPublishOptions(message);
  }

  private confirm(send: (channel: ConfirmChannel, done: (err: unknown) => void) => void): Promise<void> {
    const channel = this.channel;
    if (!channel) {
      // Desconectado (reconectando): o handler falha e a mensagem vai para o retry.
      return Promise.reject(new Error("RabbitMQ indisponível: publisher sem canal aberto"));
    }
    return new Promise<void>((resolve, reject) => {
      send(channel, (err: unknown) => {
        if (err) reject(asError(err));
        else resolve();
      });
    });
  }
}
