import type { ChannelModel, ConfirmChannel, ConsumeMessage } from "amqplib";
import type { Logger } from "@/application/ports/logger";
import {
  asError,
  decideOnFailure,
  retryCountOf,
  toIncomingMessage,
  toRetryPublishOptions,
} from "./amqp-message";
import type { MessageHandler } from "./incoming-message";
import { ConsumerTelemetry, type ProcessResult } from "./messaging-telemetry";
import type { RabbitMqParticipant } from "./rabbitmq-connection";
import {
  assertQueueTopology,
  retryQueueOf,
  type QueueDefinition,
} from "./topology";

export interface RabbitMqConsumerOptions {
  /** Mensagens entregues ao mesmo tempo, sem ack. Controla a concorrência do consumer. */
  prefetch: number;
  /** Tentativas extras depois da primeira falha, antes da DLQ. */
  maxRetries: number;
  /** Atraso de cada nova tentativa (TTL na fila de retry). */
  retryDelayMs: number;
}

/**
 * Liga uma fila a um MessageHandler, com ack manual, retry e DLQ.
 *
 * - Sucesso → ack.
 * - Mensagem inválida → nack sem requeue → DLX → DLQ.
 * - Erro transitório → cópia na fila de retry (com x-retry-count + 1) e ack da
 *   original; ao expirar o TTL, volta para a fila. Esgotou → DLQ.
 *
 * O canal é de confirmação: a cópia para o retry só é considerada gravada quando o
 * broker confirma, e só então a original recebe ack. Um crash no meio entrega a
 * mensagem de novo (at-least-once): por isso os handlers são idempotentes.
 */
export class RabbitMqConsumer implements RabbitMqParticipant {
  private channel: ConfirmChannel | null = null;
  private consumerTag: string | null = null;
  private inFlight = 0;
  private stopping = false;
  private drained: (() => void) | null = null;
  private readonly telemetry: ConsumerTelemetry;

  constructor(
    private readonly definition: QueueDefinition,
    private readonly handler: MessageHandler,
    private readonly options: RabbitMqConsumerOptions,
    private readonly logger: Logger,
  ) {
    this.telemetry = new ConsumerTelemetry(definition.queue);
  }

  get queue(): string {
    return this.definition.queue;
  }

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
    this.logger.info("rabbitmq.consumer_started", {
      queue: this.definition.queue,
      prefetch: this.options.prefetch,
    });
  }

  /**
   * Graceful shutdown: para de receber mensagens novas, espera as que estão em
   * processamento terminarem (ack/nack) e fecha o canal. O que não chegou a ser
   * entregue fica na fila para a próxima instância.
   */
  async stop(): Promise<void> {
    this.stopping = true;
    const channel = this.channel;
    if (!channel) return;

    if (this.consumerTag) {
      await channel.cancel(this.consumerTag).catch(() => undefined); // canal já pode ter caído
    }
    if (this.inFlight > 0) {
      await new Promise<void>((resolve) => (this.drained = resolve));
    }
    await channel.close().catch(() => undefined);
    this.channel = null;
    this.logger.info("rabbitmq.consumer_stopped", {
      queue: this.definition.queue,
    });
  }

  private async onMessage(
    channel: ConfirmChannel,
    msg: ConsumeMessage | null,
  ): Promise<void> {
    if (msg === null) {
      // O broker cancelou o consumer (ex.: fila apagada). Volta na próxima reconexão.
      this.logger.warn("rabbitmq.consumer_cancelled_by_broker", {
        queue: this.definition.queue,
      });
      return;
    }

    this.inFlight++;
    const log = this.logger.child({
      queue: this.definition.queue,
      messageId: msg.properties.messageId as unknown,
      routingKey: msg.fields.routingKey,
    });

    try {
      // Span CONSUMER filho do traceparent da mensagem; os logs abaixo saem com trace_id.
      await this.telemetry.process(
        {
          messageId: msg.properties.messageId,
          routingKey: msg.fields.routingKey,
          headers: msg.properties.headers,
          retryCount: retryCountOf(msg),
        },
        async (): Promise<ProcessResult> => {
          try {
            const parsed = toIncomingMessage(msg);
            if (parsed.isLeft()) throw parsed.value;

            await this.handler.handle(parsed.value);
            channel.ack(msg);
            log.debug("rabbitmq.message_processed");
            return { outcome: "ack" };
          } catch (err) {
            return {
              outcome: await this.onFailure(channel, msg, err, log),
              error: err,
            };
          }
        },
      );
    } finally {
      this.inFlight--;
      if (this.inFlight === 0 && this.drained) this.drained();
    }
  }

  private async onFailure(
    channel: ConfirmChannel,
    msg: ConsumeMessage,
    err: unknown,
    log: Logger,
  ): Promise<ProcessResult["outcome"]> {
    const decision = decideOnFailure(
      err,
      retryCountOf(msg),
      this.options.maxRetries,
    );

    try {
      if (decision.action === "retry") {
        await this.sendToRetry(channel, msg);
        channel.ack(msg);
        log.warn("rabbitmq.message_retry_scheduled", {
          err,
          attempt: decision.attempt,
          maxRetries: this.options.maxRetries,
          delayMs: this.options.retryDelayMs,
        });
        return "retry";
      } else {
        channel.nack(msg, false, false); // → DLX → DLQ
        log.error("rabbitmq.message_dead_lettered", {
          err,
          reason: decision.reason,
        });
        return "dead_letter";
      }
    } catch (channelErr) {
      // Canal caiu no meio: a mensagem não recebeu ack e volta sozinha na reconexão.
      log.error("rabbitmq.message_failure_handling_failed", {
        err,
        channelErr,
      });
      return "unsettled";
    }
  }

  private sendToRetry(
    channel: ConfirmChannel,
    msg: ConsumeMessage,
  ): Promise<void> {
    return new Promise<void>((resolve, reject) => {
      channel.sendToQueue(
        retryQueueOf(this.definition.queue),
        msg.content,
        toRetryPublishOptions(msg, this.options.retryDelayMs),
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
