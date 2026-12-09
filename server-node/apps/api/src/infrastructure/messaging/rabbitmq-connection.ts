import {
  connect,
  type ChannelModel,
  type RecoveringChannelModel,
} from "amqplib";
import type { Logger } from "@/application/ports/logger";

/**
 * Quem usa a conexão (publisher, consumers). O `setup` roda a cada (re)conexão:
 * canais morrem junto com a conexão, então cada participante recria os seus
 * (e a topologia, e o consume) toda vez.
 */
export interface RabbitMqParticipant {
  setup(model: ChannelModel): Promise<void>;
}

export interface RabbitMqConnectionOptions {
  url: string;
  participants: readonly RabbitMqParticipant[];
  logger: Logger;
  /** Tentativas no boot antes de desistir. Padrão: 5 (falha rápido se o broker não existe). */
  initialMaxRetries?: number;
}

/**
 * Conecta ao RabbitMQ com reconexão automática (recovery do amqplib 2.x).
 *
 * Recebe valores primitivos e os participantes, NÃO o objeto Config, como o
 * createRedisClient. Depois do boot, se o broker cair, tenta reconectar para
 * sempre com backoff exponencial; a cada reconexão chama o `setup` de todos.
 * Publicar enquanto está desconectado falha (o relay do outbox tenta de novo).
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
      waitForConnect: false, // devolve já, para os listeners pegarem a primeira tentativa
      setup: async (model: ChannelModel) => {
        for (const participant of participants) {
          await participant.setup(model);
        }
      },
    },
  });

  // Sem listener de "error", o processo cai mesmo com recovery ligado.
  connection.on("error", (err) => logger.error("rabbitmq.error", { err }));
  connection.on("connect", () => logger.info("rabbitmq.connected"));
  connection.on("disconnect", (err) =>
    logger.warn("rabbitmq.disconnected", { err }),
  );
  connection.on("reconnect-scheduled", ({ attempt, delay }) =>
    logger.warn("rabbitmq.reconnect_scheduled", { attempt, delayMs: delay }),
  );
  connection.on("reconnect-failed", (err) =>
    logger.error("rabbitmq.reconnect_failed", { err }),
  );
  connection.on(
    "blocked",
    (reason) => logger.warn("rabbitmq.blocked", { reason }), // broker sem memória/disco: publish trava
  );
  connection.on("unblocked", () => logger.info("rabbitmq.unblocked"));

  await connection.waitForConnect(); // broker fora do ar no boot: falha aqui
  return connection;
}
