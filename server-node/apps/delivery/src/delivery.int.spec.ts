import { RabbitMQContainer, type StartedRabbitMQContainer } from "@testcontainers/rabbitmq";
import { connect, type Channel, type ChannelModel, type ConsumeMessage, type RecoveringChannelModel } from "amqplib";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { delayBuckets } from "@/delivery/delay-buckets";
import { DeliverHandler } from "@/delivery/deliver.handler";
import { factId } from "@/delivery/fact-ids";
import { OrderPaidHandler } from "@/delivery/order-paid.handler";
import { connectRabbitMq } from "@/messaging/rabbitmq-connection";
import { RabbitMqConsumer } from "@/messaging/rabbitmq-consumer";
import { RabbitMqDeliveryPublisher } from "@/messaging/rabbitmq-publisher";
import { deadLetterQueueOf, deliverQueue, Exchanges, scheduleQueue } from "@/messaging/topology";
import { systemClock } from "@/shared/clock";
import { silentLogger } from "@/test-support/fakes";

const ORDER = "0193a000-0000-7000-8000-0000000000aa";
const TRACEPARENT = "00-0af7651916cd43dd8448eb211c80319c-b7ad6b7169203331-01";

/** O delivery inteiro (como no worker.ts), com espera de 1 s, contra um RabbitMQ de verdade. */
describe("delivery (RabbitMQ)", () => {
  let container: StartedRabbitMQContainer;
  let worker: RecoveringChannelModel;
  let inspector: ChannelModel;
  let inspect: Channel;
  const facts: ConsumeMessage[] = [];

  beforeAll(async () => {
    container = await new RabbitMQContainer("rabbitmq:4-alpine").start();

    const waitBucketsSeconds = delayBuckets(1000, 1000, 1000);
    const publisher = new RabbitMqDeliveryPublisher(waitBucketsSeconds);
    const options = { prefetch: 5, maxRetries: 1, retryDelayMs: 100 };
    worker = await connectRabbitMq({
      url: container.getAmqpUrl(),
      logger: silentLogger,
      initialMaxRetries: 0,
      participants: [
        publisher,
        new RabbitMqConsumer(
          scheduleQueue,
          new OrderPaidHandler({ publisher, clock: systemClock, logger: silentLogger, waitBucketsSeconds }),
          options,
          silentLogger,
        ),
        new RabbitMqConsumer(deliverQueue, new DeliverHandler(publisher, systemClock, silentLogger), options, silentLogger),
      ],
    });

    // Faz o papel da fila api.delivery-status: ouve tudo da exchange delivery.
    inspector = await connect(container.getAmqpUrl());
    inspect = await inspector.createChannel();
    const { queue } = await inspect.assertQueue("", { exclusive: true });
    await inspect.bindQueue(queue, Exchanges.Delivery, "delivery.*");
    await inspect.consume(queue, (msg) => msg && facts.push(msg), { noAck: true });
  }, 120_000);

  afterAll(async () => {
    await worker.close().catch(() => undefined);
    await inspector.close().catch(() => undefined);
    await container.stop();
  });

  it("order.paid → delivery.shipped na hora e delivery.delivered depois da espera", async () => {
    const paidAt = Date.now();
    inspect.publish(Exchanges.Orders, "order.paid", Buffer.from(JSON.stringify({ userId: "u1" })), {
      messageId: "evt-paid-1",
      contentType: "application/json",
      persistent: true,
      headers: { "aggregate-id": ORDER, traceparent: TRACEPARENT },
    });

    await vi.waitFor(() => expect(facts).toHaveLength(2), { timeout: 15_000, interval: 100 });

    const [shipped, delivered] = facts as [ConsumeMessage, ConsumeMessage];
    expect(shipped.fields.routingKey).toBe("delivery.shipped");
    expect(delivered.fields.routingKey).toBe("delivery.delivered");

    for (const [msg, fact] of [[shipped, "shipped"], [delivered, "delivered"]] as const) {
      expect(msg.properties).toMatchObject({
        messageId: factId(ORDER, fact),
        type: `delivery.${fact}`,
        appId: "delivery",
        contentType: "application/json",
        headers: { "aggregate-id": ORDER, traceparent: TRACEPARENT },
      });
    }

    const { shippedAt } = JSON.parse(shipped.content.toString()) as { shippedAt: string };
    const { deliveredAt } = JSON.parse(delivered.content.toString()) as { deliveredAt: string };
    expect(Date.parse(shippedAt)).toBeGreaterThanOrEqual(paidAt - 1000);
    // A fila de espera segurou a mensagem por ~1 s.
    expect(Date.parse(deliveredAt) - Date.parse(shippedAt)).toBeGreaterThanOrEqual(900);
  });

  it("order.paid sem aggregate-id vai para a DLQ, sem publicar nada", async () => {
    const before = facts.length;
    inspect.publish(Exchanges.Orders, "order.paid", Buffer.from("{}"), { messageId: "evt-bad", persistent: true });

    const dlq = deadLetterQueueOf(scheduleQueue.queue);
    await vi.waitFor(async () => expect((await inspect.checkQueue(dlq)).messageCount).toBe(1), { timeout: 5000 });
    expect(facts).toHaveLength(before);
  });
});
