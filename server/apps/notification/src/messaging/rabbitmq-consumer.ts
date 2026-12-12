import type { ChannelModel, ConfirmChannel, ConsumeMessage } from "amqplib";
import type { Logger } from "@/shared/logger";
import {
  asError,
  decideOnFailure,
  originalRoutingKeyOf,
  retryCountOf,
  toIncomingMessage,
  toRetryPublishOptions,
} from "./amqp-message";
import type { MessageHandler } from "./incoming-message";
import type { RabbitMqParticipant } from "./rabbitmq-connection";
import { assertQueueTopology, retryQueueOf, type QueueDefinition } from "./topology";

export interface RabbitMqConsumerOptions {
  prefetch: number;
  maxRetries: number;
  retryDelayMs: number;
}

/**
 * Liga uma fila a um MessageHandler (mesmo desenho do consumer da api, sem a telemetria):
 * sucesso → ack; inválida → nack → DLQ; transitório → cópia confirmada no retry e ack da
 * original; esgotou → DLQ. At-least-once: os handlers são idempotentes.
 */
export class RabbitMqConsumer implements RabbitMqParticipant {
  private channel: ConfirmChannel | null = null;
  private consumerTag: string | null = null;
  private inFlight = 0;
  private stopping = false;
  private drained: (() => void) | null = null;

  constructor(
    private readonly definition: QueueDefinition,
    private readonly handler: MessageHandler,
    private readonly options: RabbitMqConsumerOptions,
    private readonly logger: Logger,
  ) {}

  async setup(model: ChannelModel): Promise<void> {
    if (this.stopping) return;

    const channel = await model.createConfirmChannel();
    await assertQueueTopology(channel, this.definition);
    await channel.prefetch(this.options.prefetch);

    const { consumerTag } = await channel.consume(
      this.definition.queue,
      (msg) => void this.onMessage(channel, msg),
      { noAck: false },
    );
    this.channel = channel;
    this.consumerTag = consumerTag;
    this.logger.info({ queue: this.definition.queue, prefetch: this.options.prefetch }, "rabbitmq.consumer_started");
  }

  /** Para de receber, espera as mensagens em processamento e fecha o canal. */
  async stop(): Promise<void> {
    this.stopping = true;
    const channel = this.channel;
    if (!channel) return;

    if (this.consumerTag) {
      await channel.cancel(this.consumerTag).catch(() => undefined);
    }
    if (this.inFlight > 0) {
      await new Promise<void>((resolve) => (this.drained = resolve));
    }
    await channel.close().catch(() => undefined);
    this.channel = null;
    this.logger.info({ queue: this.definition.queue }, "rabbitmq.consumer_stopped");
  }

  private async onMessage(channel: ConfirmChannel, msg: ConsumeMessage | null): Promise<void> {
    if (msg === null) {
      this.logger.warn({ queue: this.definition.queue }, "rabbitmq.consumer_cancelled_by_broker");
      return;
    }

    this.inFlight++;
    const log = this.logger.child({
      queue: this.definition.queue,
      messageId: msg.properties.messageId as unknown,
      routingKey: originalRoutingKeyOf(msg),
    });

    try {
      await this.handler.handle(toIncomingMessage(msg));
      channel.ack(msg);
      log.debug("rabbitmq.message_processed");
    } catch (err) {
      await this.onFailure(channel, msg, err, log);
    } finally {
      this.inFlight--;
      if (this.inFlight === 0 && this.drained) this.drained();
    }
  }

  private async onFailure(channel: ConfirmChannel, msg: ConsumeMessage, err: unknown, log: Logger): Promise<void> {
    const decision = decideOnFailure(err, retryCountOf(msg), this.options.maxRetries);
    try {
      if (decision.action === "retry") {
        await this.sendToRetry(channel, msg);
        channel.ack(msg);
        log.warn(
          { err, attempt: decision.attempt, maxRetries: this.options.maxRetries, delayMs: this.options.retryDelayMs },
          "rabbitmq.message_retry_scheduled",
        );
      } else {
        channel.nack(msg, false, false); // → DLX → DLQ
        log.error({ err, reason: decision.reason }, "rabbitmq.message_dead_lettered");
      }
    } catch (channelErr) {
      // Canal caiu no meio: sem ack, a mensagem volta sozinha na reconexão.
      log.error({ err, channelErr }, "rabbitmq.message_failure_handling_failed");
    }
  }

  private sendToRetry(channel: ConfirmChannel, msg: ConsumeMessage): Promise<void> {
    return new Promise<void>((resolve, reject) => {
      channel.sendToQueue(
        retryQueueOf(this.definition.queue),
        msg.content,
        toRetryPublishOptions(msg, this.options.retryDelayMs),
        (err: unknown) => {
          if (err) reject(asError(err));
          else resolve();
        },
      );
    });
  }
}
