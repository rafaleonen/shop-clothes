import { connect, type ChannelModel, type RecoveringChannelModel } from "amqplib";
import type { Logger } from "@/shared/logger";

/** Quem usa a conexão. O `setup` roda a cada (re)conexão e recria canais, topologia e consume. */
export interface RabbitMqParticipant {
  setup(model: ChannelModel): Promise<void>;
}

export interface RabbitMqConnectionOptions {
  url: string;
  participants: readonly RabbitMqParticipant[];
  logger: Logger;
  /** Tentativas no boot antes de desistir. */
  initialMaxRetries?: number;
}

/**
 * Conecta com reconexão automática (recovery do amqplib 2.x), como a api: no boot falha
 * depois de `initialMaxRetries`; depois, reconecta para sempre com backoff e chama o `setup`
 * de todos os participantes, na ordem.
 */
export async function connectRabbitMq({
  url,
  participants,
  logger,
  initialMaxRetries = 5,
}: RabbitMqConnectionOptions): Promise<RecoveringChannelModel> {
  const connection = await connect(url, {
    recovery: {
      initialDelay: 200,
      maxDelay: 10_000,
      initialMaxRetries,
      maxRetries: Infinity,
      waitForConnect: false,
      setup: async (model: ChannelModel) => {
        for (const participant of participants) {
          await participant.setup(model);
        }
      },
    },
  });

  // Sem listener de "error", o processo cai mesmo com recovery ligado.
  connection.on("error", (err) => logger.error({ err }, "rabbitmq.error"));
  connection.on("connect", () => logger.info("rabbitmq.connected"));
  connection.on("disconnect", (err) => logger.warn({ err }, "rabbitmq.disconnected"));
  connection.on("reconnect-scheduled", ({ attempt, delay }) =>
    logger.warn({ attempt, delayMs: delay }, "rabbitmq.reconnect_scheduled"),
  );
  connection.on("reconnect-failed", (err) => logger.error({ err }, "rabbitmq.reconnect_failed"));
  connection.on("blocked", (reason) => logger.warn({ reason }, "rabbitmq.blocked"));
  connection.on("unblocked", () => logger.info("rabbitmq.unblocked"));

  await connection.waitForConnect();
  return connection;
}
