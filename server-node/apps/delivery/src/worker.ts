import { loadEnv } from "@/config/env";
import { delayBuckets } from "@/delivery/delay-buckets";
import { DeliverHandler } from "@/delivery/deliver.handler";
import { OrderShippedHandler } from "@/delivery/order-shipped.handler";
import { connectRabbitMq } from "@/messaging/rabbitmq-connection";
import { RabbitMqConsumer } from "@/messaging/rabbitmq-consumer";
import { RabbitMqDeliveryPublisher } from "@/messaging/rabbitmq-publisher";
import { deliverQueue, scheduleQueue } from "@/messaging/topology";
import { systemClock } from "@/shared/clock";
import { createLogger } from "@/shared/logger";

const env = loadEnv();
const logger = createLogger({ level: env.LOG_LEVEL, pretty: env.LOG_PRETTY });

const waitBucketsSeconds = delayBuckets(
  env.DELIVERY_MIN_DELAY_MS,
  env.DELIVERY_MAX_DELAY_MS,
  env.DELIVERY_DELAY_STEP_MS,
);

const publisher = new RabbitMqDeliveryPublisher(waitBucketsSeconds);
const consumerOptions = {
  prefetch: env.RABBITMQ_PREFETCH,
  maxRetries: env.RABBITMQ_MAX_RETRIES,
  retryDelayMs: env.RABBITMQ_RETRY_DELAY_MS,
};
const consumers = [
  new RabbitMqConsumer(
    scheduleQueue,
    new OrderShippedHandler({ publisher, clock: systemClock, logger, waitBucketsSeconds }),
    consumerOptions,
    logger,
  ),
  new RabbitMqConsumer(deliverQueue, new DeliverHandler(publisher, systemClock, logger), consumerOptions, logger),
];

// O publisher primeiro: declara as filas de espera e a delivery.deliver antes de os consumers
// começarem a receber.
const connection = await connectRabbitMq({
  url: env.RABBITMQ_URL,
  participants: [publisher, ...consumers],
  logger,
});
logger.info({ waitBucketsSeconds }, "delivery.started");

let shuttingDown = false;

async function shutdown(signal: NodeJS.Signals): Promise<void> {
  if (shuttingDown) return;
  shuttingDown = true;
  logger.info({ signal }, "delivery.shutting_down");
  // As entregas agendadas ficam nas filas de espera do broker: nada se perde ao parar.
  await Promise.all(consumers.map((consumer) => consumer.stop()));
  await connection.close().catch((err: unknown) => logger.error({ err }, "rabbitmq.close_failed"));
  process.exit(0);
}

process.on("SIGTERM", (signal) => void shutdown(signal));
process.on("SIGINT", (signal) => void shutdown(signal));
