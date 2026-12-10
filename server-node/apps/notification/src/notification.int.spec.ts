import { PostgreSqlContainer, type StartedPostgreSqlContainer } from "@testcontainers/postgresql";
import { RabbitMQContainer, type StartedRabbitMQContainer } from "@testcontainers/rabbitmq";
import { RedisContainer, type StartedRedisContainer } from "@testcontainers/redis";
import { connect, type Channel, type ChannelModel, type RecoveringChannelModel } from "amqplib";
import { Redis } from "ioredis";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { PgRecipientDirectory } from "@/infrastructure/pg-recipient-directory";
import { RedisDeduplicator } from "@/infrastructure/redis-deduplicator";
import { connectRabbitMq } from "@/messaging/rabbitmq-connection";
import { RabbitMqConsumer } from "@/messaging/rabbitmq-consumer";
import { deadLetterQueueOf, emailQueue, Exchanges, pushQueue } from "@/messaging/topology";
import { OrderNotificationHandler } from "@/notifications/order-notification.handler";
import { ana, FakeNotifier, ORDER_ID, silentLogger } from "@/test-support/fakes";

const UNKNOWN_ORDER = "0193a000-0000-7000-8000-0000000000ff";

/** O notification inteiro (como no worker.ts), com notifiers fake, contra RabbitMQ, Postgres e Redis de verdade. */
describe("notification (RabbitMQ + Postgres + Redis)", () => {
  let rabbit: StartedRabbitMQContainer;
  let postgres: StartedPostgreSqlContainer;
  let redisContainer: StartedRedisContainer;
  let pool: pg.Pool;
  let redis: Redis;
  let worker: RecoveringChannelModel;
  let publisherModel: ChannelModel;
  let publisher: Channel;
  const email = new FakeNotifier("email");
  const push = new FakeNotifier("push");

  beforeAll(async () => {
    [rabbit, postgres, redisContainer] = await Promise.all([
      new RabbitMQContainer("rabbitmq:4-alpine").start(),
      new PostgreSqlContainer("postgres:17-alpine").start(),
      new RedisContainer("redis:7-alpine").start(),
    ]);

    // Só as colunas que o notification lê (o schema de verdade está em contracts/db/migrations).
    pool = new pg.Pool({ connectionString: postgres.getConnectionUri() });
    await pool.query(`
      CREATE TABLE users (id uuid PRIMARY KEY, name text NOT NULL, email text NOT NULL, phone text);
      CREATE TABLE orders (id uuid PRIMARY KEY, user_id uuid NOT NULL REFERENCES users (id));
    `);
    await pool.query("INSERT INTO users VALUES ($1, $2, $3, $4)", [ana.userId, ana.name, ana.email, ana.phone]);
    await pool.query("INSERT INTO orders VALUES ($1, $2)", [ORDER_ID, ana.userId]);

    redis = new Redis(redisContainer.getConnectionUrl());
    const recipients = new PgRecipientDirectory(pool);
    const dedup = new RedisDeduplicator(redis, 60);
    const options = { prefetch: 5, maxRetries: 1, retryDelayMs: 100 };

    worker = await connectRabbitMq({
      url: rabbit.getAmqpUrl(),
      logger: silentLogger,
      initialMaxRetries: 0,
      participants: [
        { queue: emailQueue, notifier: email },
        { queue: pushQueue, notifier: push },
      ].map(
        ({ queue, notifier }) =>
          new RabbitMqConsumer(
            queue,
            new OrderNotificationHandler({ notifier, recipients, dedup, logger: silentLogger }),
            options,
            silentLogger,
          ),
      ),
    });

    publisherModel = await connect(rabbit.getAmqpUrl());
    publisher = await publisherModel.createChannel();
  }, 180_000);

  afterAll(async () => {
    await worker.close().catch(() => undefined);
    await publisherModel.close().catch(() => undefined);
    await pool.end();
    redis.disconnect();
    await Promise.all([rabbit.stop(), postgres.stop(), redisContainer.stop()]);
  });

  function publish(routingKey: string, messageId: string, aggregateId: string, body: unknown): void {
    publisher.publish(Exchanges.Orders, routingKey, Buffer.from(JSON.stringify(body)), {
      messageId,
      type: routingKey,
      contentType: "application/json",
      persistent: true,
      appId: "api",
      headers: { "aggregate-id": aggregateId },
    });
  }

  it("order.shipped: um e-mail e uma push para o dono do pedido; a reentrega não duplica", async () => {
    const body = { userId: ana.userId, shippedAt: "2026-01-01T10:00:00.000Z" };
    publish("order.shipped", "0193a000-0000-7000-8000-0000000000e1", ORDER_ID, body);

    await vi.waitFor(
      () => {
        expect(email.sent).toHaveLength(1);
        expect(push.sent).toHaveLength(1);
      },
      { timeout: 10_000 },
    );
    expect(email.sent[0]!.recipient).toEqual(ana);
    expect(push.sent[0]!.message.title).toContain("a caminho");
    expect(await redis.exists("notification:email:0193a000-0000-7000-8000-0000000000e1")).toBe(1);

    // Mesmo messageId de novo (at-least-once): ignorado pelos dois canais.
    publish("order.shipped", "0193a000-0000-7000-8000-0000000000e1", ORDER_ID, body);
    await new Promise((resolve) => setTimeout(resolve, 1_000));
    expect(email.sent).toHaveLength(1);
    expect(push.sent).toHaveLength(1);
  });

  it("pedido inexistente vai direto para a DLQ de cada fila", async () => {
    publish("order.delivered", "0193a000-0000-7000-8000-0000000000e2", UNKNOWN_ORDER, {
      deliveredAt: "2026-01-01T10:00:00.000Z",
    });

    await vi.waitFor(
      async () => {
        for (const queue of [emailQueue.queue, pushQueue.queue]) {
          const { messageCount } = await publisher.checkQueue(deadLetterQueueOf(queue));
          expect(messageCount).toBe(1);
        }
      },
      { timeout: 10_000, interval: 200 },
    );
  });
});
