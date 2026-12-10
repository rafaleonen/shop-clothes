import type { Logger } from "@/application/ports/logger";
import { DeliverOrder } from "@/application/use-cases/order/deliver-order.use-case";
import { MarkOrderDeliveryFailed } from "@/application/use-cases/order/mark-order-delivery-failed.use-case";
import { MarkOrderPaid } from "@/application/use-cases/order/mark-order-paid.use-case";
import { MarkOrderPaymentFailed } from "@/application/use-cases/order/mark-order-payment-failed.use-case";
import { MarkOrderRefunded } from "@/application/use-cases/order/mark-order-refunded.use-case";
import { ShipOrder } from "@/application/use-cases/order/ship-order.use-case";
import { ProcessOrderPayment } from "@/application/use-cases/payment/process-order-payment.use-case";
import { RefundOrder } from "@/application/use-cases/payment/refund-order.use-case";
import { RecordBestSellersOnOrderPaid } from "@/application/use-cases/best-sellers/record-best-sellers-on-order-paid.use-case";
import {
  PURGE_EXPIRED_RECORDS_JOB,
  PurgeExpiredRecords,
} from "@/application/use-cases/maintenance/purge-expired-records.use-case";
import { PublishOutboxBatch } from "@/application/use-cases/outbox/publish-outbox-batch.use-case";
import { ReleaseStockOnPaymentFailed } from "@/application/use-cases/stock/release-stock-on-payment-failed.use-case";
import { StockAllocationService } from "@/domain/services/stock-allocation.service";
import type { Config } from "@/infrastructure/config/env";
import {
  DeliveryStatusConsumer,
  deliveryStatusQueue,
} from "@/infrastructure/messaging/consumers/delivery-status.consumer";
import {
  OrderCreatedPaymentConsumer,
  orderCreatedPaymentQueue,
} from "@/infrastructure/messaging/consumers/order-created-payment.consumer";
import {
  OrderDeliveryFailedRefundConsumer,
  orderDeliveryFailedRefundQueue,
} from "@/infrastructure/messaging/consumers/order-delivery-failed-refund.consumer";
import {
  OrderPaidBestSellersConsumer,
  orderPaidBestSellersQueue,
} from "@/infrastructure/messaging/consumers/order-paid-best-sellers.consumer";
import {
  OrderPaymentFailedStockReleaseConsumer,
  orderPaymentFailedStockReleaseQueue,
} from "@/infrastructure/messaging/consumers/order-payment-failed-stock-release.consumer";
import { OutboxRelay } from "@/infrastructure/messaging/outbox-relay";
import { connectRabbitMq } from "@/infrastructure/messaging/rabbitmq-connection";
import { RabbitMqConsumer } from "@/infrastructure/messaging/rabbitmq-consumer";
import { RabbitMqPublisher } from "@/infrastructure/messaging/rabbitmq-publisher";
import { HttpPaymentGateway } from "@/infrastructure/payment/http-payment-gateway";
import { RedisBestSellersRanking } from "@/infrastructure/redis/read-models/redis-best-sellers-ranking";
import { PeriodicJob } from "@/infrastructure/scheduling/periodic-job";
import { createSharedResources } from "../shared-resources";

/** O worker montado. Já está rodando quando `createWorker` resolve. */
export interface Worker {
  logger: Logger;
  /**
   * Shutdown, na ordem: para os consumers (esperando as mensagens em processamento), depois o
   * relay e a retenção (esperando o lote em andamento), e por fim fecha RabbitMQ, Postgres e
   * Redis.
   */
  stop(): Promise<void>;
}

/**
 * Composition root do worker: tudo o que roda em segundo plano, fora do HTTP. Mesma imagem e
 * mesmo código da api, outro processo (`pnpm dev:worker`, `node dist/worker.js`):
 * - **relay do outbox**: publica no RabbitMQ o que os casos de uso gravaram em outbox_messages;
 * - **consumers**: pagamento (`order.created` → payment → PAID / PAYMENT_FAILED), status da entrega
 *   (`delivery.*` → SHIPPED / DELIVERED / DELIVERY_FAILED), estorno (`order.delivery_failed` →
 *   payment → REFUNDED), best-sellers (`order.paid`) e liberação de estoque (`order.payment_failed`);
 * - **retenção**: apaga outbox publicado, inbox e idempotency keys vencidas (a cada 1 h).
 *
 * Várias réplicas podem rodar juntas: o relay pega lotes com `FOR UPDATE SKIP LOCKED`, os
 * consumers dividem as filas (e deduplicam pela inbox) e a retenção usa o JobLock.
 */
export async function createWorker(config: Config): Promise<Worker> {
  const shared = await createSharedResources(config, "api-worker");
  const { logger, clock, redis, repositories, unitOfWork } = shared;

  // ---- Casos de uso das transições do pedido (todos pela inbox + outbox). ----
  const transitions = { unitOfWork, clock, logger };
  const allocation = new StockAllocationService();
  const paymentGateway = new HttpPaymentGateway({
    baseUrl: config.PAYMENT_URL,
    timeoutMs: config.PAYMENT_TIMEOUT_MS,
  });

  // ---- RabbitMQ: o publisher para o relay e um consumer por fila. ----
  const consumerOptions = {
    prefetch: config.RABBITMQ_PREFETCH,
    maxRetries: config.RABBITMQ_MAX_RETRIES,
    retryDelayMs: config.RABBITMQ_RETRY_DELAY_MS,
  };
  const publisher = new RabbitMqPublisher();
  const consumers = [
    new RabbitMqConsumer(
      orderCreatedPaymentQueue,
      new OrderCreatedPaymentConsumer(
        new ProcessOrderPayment(
          paymentGateway,
          new MarkOrderPaid(transitions, allocation),
          new MarkOrderPaymentFailed(transitions),
          clock,
          logger,
        ),
        consumerOptions.maxRetries,
      ),
      consumerOptions,
      logger,
    ),
    new RabbitMqConsumer(
      deliveryStatusQueue,
      new DeliveryStatusConsumer(
        new ShipOrder(transitions),
        new DeliverOrder(transitions),
        new MarkOrderDeliveryFailed(transitions),
      ),
      consumerOptions,
      logger,
    ),
    new RabbitMqConsumer(
      orderDeliveryFailedRefundQueue,
      new OrderDeliveryFailedRefundConsumer(
        new RefundOrder(repositories.orders, paymentGateway, new MarkOrderRefunded(transitions)),
      ),
      consumerOptions,
      logger,
    ),
    new RabbitMqConsumer(
      orderPaidBestSellersQueue,
      new OrderPaidBestSellersConsumer(
        new RecordBestSellersOnOrderPaid(new RedisBestSellersRanking(redis), logger),
      ),
      consumerOptions,
      logger,
    ),
    new RabbitMqConsumer(
      orderPaymentFailedStockReleaseQueue,
      new OrderPaymentFailedStockReleaseConsumer(
        new ReleaseStockOnPaymentFailed(unitOfWork, allocation, clock, logger),
      ),
      consumerOptions,
      logger,
    ),
  ];
  const rabbit = await connectRabbitMq({
    url: config.RABBITMQ_URL,
    participants: [publisher, ...consumers],
    logger,
  });

  // ---- Relay do outbox. ----
  const outboxRelay = new OutboxRelay(
    new PublishOutboxBatch(unitOfWork, publisher, clock, logger),
    { intervalMs: config.OUTBOX_RELAY_INTERVAL_MS, batchSize: config.OUTBOX_RELAY_BATCH_SIZE },
    logger,
  );

  // ---- Retenção: uma réplica por vez (JobLock); a primeira rodada é já no boot. ----
  const purge = new PurgeExpiredRecords(
    unitOfWork,
    {
      outboxHours: config.OUTBOX_RETENTION_HOURS,
      inboxHours: config.INBOX_RETENTION_HOURS,
      idempotencyKeyHours: config.IDEMPOTENCY_KEY_RETENTION_HOURS,
      batchSize: config.RETENTION_PURGE_BATCH_SIZE,
    },
    clock,
    logger,
  );
  const retentionPurge = new PeriodicJob(
    () => purge.execute(),
    { name: PURGE_EXPIRED_RECORDS_JOB, intervalMs: config.RETENTION_PURGE_INTERVAL_MS },
    logger,
  );

  outboxRelay.start();
  retentionPurge.start();

  return {
    logger,
    stop: async () => {
      // 1. Para de pegar mensagens novas e espera as em processamento (usam pg e redis).
      await Promise.all(consumers.map((consumer) => consumer.stop()));
      // 2. Relay (usa pg e rabbit) e retenção (usa pg) terminam o lote em andamento.
      await Promise.all([outboxRelay.stop(), retentionPurge.stop()]);
      // 3. Conexões, depois que ninguém mais as usa.
      await rabbit.close();
      await shared.close();
    },
  };
}
