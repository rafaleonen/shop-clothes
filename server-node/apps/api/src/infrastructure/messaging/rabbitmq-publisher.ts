import type { ChannelModel, ConfirmChannel } from "amqplib";
import type {
  EventPublisher,
  OutboundMessage,
} from "@/application/ports/event-publisher";
import { asError, toPublishArgs } from "./amqp-message";
import { tracePublish } from "./messaging-telemetry";
import type { RabbitMqParticipant } from "./rabbitmq-connection";
import { assertExchanges } from "./topology";

/**
 * Publica eventos com publisher confirms: `publish` só resolve quando o broker
 * confirma que gravou a mensagem. Sem confirm, um crash logo depois do publish
 * perderia o evento, e o relay do outbox já o teria marcado como publicado.
 *
 * Mensagem sem fila ligada à routing key é descartada pelo broker (e ainda
 * assim confirmada): quem garante as filas são os consumers, ao declarar a topologia.
 */
export class RabbitMqPublisher implements EventPublisher, RabbitMqParticipant {
  private channel: ConfirmChannel | null = null;

  async setup(model: ChannelModel): Promise<void> {
    const channel = await model.createConfirmChannel();
    await assertExchanges(channel);
    channel.on("close", () => {
      if (this.channel === channel) this.channel = null;
    });
    this.channel = channel;
  }

  async publish(message: OutboundMessage): Promise<void> {
    // O span de publicação é filho do traceparent gravado no outbox (a requisição de origem),
    // e o traceparent da mensagem passa a ser o deste span.
    await tracePublish(message, (headers) =>
      this.publishOnChannel({ ...message, headers }),
    );
  }

  private async publishOnChannel(message: OutboundMessage): Promise<void> {
    const channel = this.channel;
    if (!channel) {
      // Desconectado (reconectando). O relay deixa a mensagem no outbox e tenta depois.
      throw new Error("RabbitMQ indisponível: publisher sem canal aberto");
    }

    const { exchange, routingKey, content, options } = toPublishArgs(message);
    await new Promise<void>((resolve, reject) => {
      channel.publish(
        exchange,
        routingKey,
        content,
        options,
        (err: unknown) => {
          if (err) {
            reject(asError(err));
          } else {
            resolve();
          }
        },
      );
    });
  }
}
