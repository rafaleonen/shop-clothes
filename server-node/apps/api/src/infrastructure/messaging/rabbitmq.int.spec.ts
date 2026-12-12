import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import {
  RabbitMQContainer,
  type StartedRabbitMQContainer,
} from "@testcontainers/rabbitmq";
import { connect, type Channel, type ChannelModel } from "amqplib";
import type { OutboundMessage } from "@/application/ports/event-publisher";
import { SpyLogger } from "@test/fakes/spy-logger";
import {
  InvalidMessageError,
  type IncomingMessage,
  type MessageHandler,
} from "./incoming-message";
import { connectRabbitMq } from "./rabbitmq-connection";
import { RabbitMqConsumer } from "./rabbitmq-consumer";
import { RabbitMqPublisher } from "./rabbitmq-publisher";
import { deadLetterQueueOf, Exchanges, type QueueDefinition } from "./topology";

/** Handler de teste: guarda o que recebeu e falha conforme o roteiro. */
class ScriptedHandler implements MessageHandler {
  readonly received: IncomingMessage[] = [];

  constructor(
    private readonly behavior: (attempt: number) => Promise<void> = () =>
      Promise.resolve(),
  ) {}

  async handle(message: IncomingMessage): Promise<void> {
    this.received.push(message);
    await this.behavior(this.received.length);
  }
}

let seq = 0;
const outbound = (
  routingKey: string,
  payload: unknown = { ok: true },
): OutboundMessage => ({
  messageId: `event-${++seq}`,
  routingKey,
  aggregateId: "order-1",
  occurredAt: new Date("2026-12-08T15:00:00Z"),
  payload,
  headers: { traceparent: "00-trace-span-01" },
});

describe("RabbitMQ (publisher + consumer)", () => {
  let container: StartedRabbitMQContainer;
  let inspector: ChannelModel; // conexão crua, só para olhar as filas
  let inspect: Channel;
  const opened: { close(): Promise<void> }[] = [];

  beforeAll(async () => {
    container = await new RabbitMQContainer("rabbitmq:4-alpine").start();
    inspector = await connect(container.getAmqpUrl());
    inspect = await inspector.createChannel();
  }, 120_000);

  afterAll(async () => {
    for (const c of opened.reverse()) await c.close().catch(() => undefined);
    await inspector.close();
    await container.stop();
  });

  /** Sobe publisher + um consumer numa fila exclusiva do teste. */
  async function start(
    handler: MessageHandler,
    routingKey: string,
    options = { prefetch: 5, maxRetries: 2, retryDelayMs: 100 },
    exchange?: string,
  ) {
    const definition: QueueDefinition = {
      queue: `test.${routingKey}`,
      bindings: [routingKey],
      ...(exchange === undefined ? {} : { exchange }),
    };
    const logger = new SpyLogger();
    const publisher = new RabbitMqPublisher();
    const consumer = new RabbitMqConsumer(definition, handler, options, logger);
    const connection = await connectRabbitMq({
      url: container.getAmqpUrl(),
      participants: [publisher, consumer],
      logger,
      initialMaxRetries: 0,
    });
    opened.push(connection);
    return { publisher, consumer, connection, definition, logger };
  }

  const dlqCount = async (queue: string) =>
    (await inspect.checkQueue(deadLetterQueueOf(queue))).messageCount;

  it("entrega a mensagem publicada com id, routing key, agregado, corpo e headers", async () => {
    const handler = new ScriptedHandler();
    const { publisher } = await start(handler, "order.happy");

    const message = outbound("order.happy", { paidAt: "2026-12-08T15:00:00Z" });
    await publisher.publish(message);

    await vi.waitFor(() => expect(handler.received).toHaveLength(1), {
      timeout: 5000,
    });
    expect(handler.received[0]).toMatchObject({
      messageId: message.messageId,
      routingKey: "order.happy",
      aggregateId: "order-1",
      body: { paidAt: "2026-12-08T15:00:00Z" },
      headers: { traceparent: "00-trace-span-01" },
    });
  });

  it("erro transitório: tenta de novo e processa quando volta a funcionar", async () => {
    const handler = new ScriptedHandler(async (attempt) => {
      if (attempt < 3) throw new Error("redis fora do ar");
    });
    const { publisher, definition } = await start(handler, "order.flaky");

    await publisher.publish(outbound("order.flaky"));

    await vi.waitFor(() => expect(handler.received).toHaveLength(3), {
      timeout: 5000,
    });
    expect(handler.received.map((m) => m.headers["x-retry-count"])).toEqual([
      undefined,
      1,
      2,
    ]);
    // A volta do retry passa por dead-letter (que troca a routing key pelo nome da fila): o
    // consumer precisa continuar vendo a original, porque despacha por ela.
    expect(handler.received.map((m) => m.routingKey)).toEqual([
      "order.flaky",
      "order.flaky",
      "order.flaky",
    ]);
    expect(await dlqCount(definition.queue)).toBe(0);
  });

  it("esgotou as tentativas: vai para a DLQ", async () => {
    const handler = new ScriptedHandler(() =>
      Promise.reject(new Error("sempre falha")),
    );
    const { publisher, definition, logger } = await start(
      handler,
      "order.doomed",
    );

    await publisher.publish(outbound("order.doomed"));

    await vi.waitFor(
      async () => expect(await dlqCount(definition.queue)).toBe(1),
      { timeout: 5000 },
    );
    expect(handler.received).toHaveLength(3); // 1ª entrega + 2 retries
    expect(logger.entries.map((e) => e.message)).toContain(
      "rabbitmq.message_dead_lettered",
    );
  });

  it("mensagem inválida vai direto para a DLQ, sem retry", async () => {
    const handler = new ScriptedHandler(() =>
      Promise.reject(new InvalidMessageError("payload inválido")),
    );
    const { publisher, definition } = await start(handler, "order.invalid");

    await publisher.publish(outbound("order.invalid"));

    await vi.waitFor(
      async () => expect(await dlqCount(definition.queue)).toBe(1),
      { timeout: 5000 },
    );
    expect(handler.received).toHaveLength(1);
  });

  it("mensagem sem aggregate-id nem chega ao handler: DLQ", async () => {
    const handler = new ScriptedHandler();
    const { definition } = await start(handler, "order.malformed");

    inspect.publish("orders", "order.malformed", Buffer.from("{}"), {
      messageId: "event-x",
    });

    await vi.waitFor(
      async () => expect(await dlqCount(definition.queue)).toBe(1),
      { timeout: 5000 },
    );
    expect(handler.received).toHaveLength(0);
  });

  it("fila ligada à exchange delivery recebe o que o delivery publica (e só isso)", async () => {
    const handler = new ScriptedHandler();
    await start(handler, "delivery.delivered", undefined, Exchanges.Delivery);

    // Publicado como o delivery publicaria: direto na exchange `delivery`.
    inspect.publish(
      Exchanges.Delivery,
      "delivery.delivered",
      Buffer.from(JSON.stringify({ deliveredAt: "2026-12-10T14:30:00.000Z" })),
      { messageId: "delivery-1", headers: { "aggregate-id": "order-1" } },
    );
    // A mesma routing key na exchange de pedidos não chega a esta fila.
    inspect.publish(Exchanges.Orders, "delivery.delivered", Buffer.from("{}"), {
      messageId: "orders-1",
      headers: { "aggregate-id": "order-1" },
    });

    await vi.waitFor(() => expect(handler.received).toHaveLength(1), { timeout: 5000 });
    expect(handler.received[0]).toMatchObject({
      messageId: "delivery-1",
      routingKey: "delivery.delivered",
      aggregateId: "order-1",
      body: { deliveredAt: "2026-12-10T14:30:00.000Z" },
    });
  });

  it("obsoleteBindings: desfaz a ligação antiga; num broker novo (sem a ligação) não falha", async () => {
    const queue = "test.obsolete";
    const old: QueueDefinition = { queue, bindings: ["delivery.shipped"], exchange: Exchanges.Delivery };
    const current: QueueDefinition = {
      queue,
      bindings: ["delivery.delivered"],
      exchange: Exchanges.Delivery,
      obsoleteBindings: ["delivery.shipped"],
    };
    const handler = new ScriptedHandler();
    const connectWith = async (definition: QueueDefinition) => {
      const logger = new SpyLogger();
      const connection = await connectRabbitMq({
        url: container.getAmqpUrl(),
        participants: [new RabbitMqConsumer(definition, handler, { prefetch: 5, maxRetries: 0, retryDelayMs: 100 }, logger)],
        logger,
        initialMaxRetries: 0,
      });
      opened.push(connection);
      return connection;
    };

    // A versão anterior ligou o delivery.shipped; a atual desfaz (e a 2ª vez já não acha a ligação).
    await (await connectWith(old)).close();
    await connectWith(current);
    await connectWith(current);

    inspect.publish(Exchanges.Delivery, "delivery.shipped", Buffer.from("{}"), {
      messageId: "old-1",
      headers: { "aggregate-id": "order-1" },
    });
    inspect.publish(Exchanges.Delivery, "delivery.delivered", Buffer.from("{}"), {
      messageId: "new-1",
      headers: { "aggregate-id": "order-1" },
    });

    await vi.waitFor(() => expect(handler.received.length).toBeGreaterThanOrEqual(1), { timeout: 5000 });
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(handler.received.map((m) => m.routingKey)).toEqual(["delivery.delivered"]);
  });

  it("stop espera a mensagem em processamento terminar antes de fechar", async () => {
    let finish!: () => void;
    const handler = new ScriptedHandler(
      () => new Promise<void>((resolve) => (finish = resolve)),
    );
    const { publisher, consumer, definition } = await start(
      handler,
      "order.slow",
    );

    await publisher.publish(outbound("order.slow"));
    await vi.waitFor(() => expect(handler.received).toHaveLength(1), {
      timeout: 5000,
    });

    let stopped = false;
    const stopping = consumer.stop().then(() => (stopped = true));
    await new Promise((r) => setTimeout(r, 200));
    expect(stopped).toBe(false); // ainda esperando o handler

    finish();
    await stopping;
    expect(stopped).toBe(true);
    // Recebeu ack: não sobrou nada na fila nem na DLQ.
    expect((await inspect.checkQueue(definition.queue)).messageCount).toBe(0);
    expect(await dlqCount(definition.queue)).toBe(0);
  });

  it("publish sem conexão falha (o relay tenta de novo depois)", async () => {
    const publisher = new RabbitMqPublisher(); // nunca recebeu setup
    await expect(publisher.publish(outbound("order.paid"))).rejects.toThrow(
      "RabbitMQ indisponível",
    );
  });
});
