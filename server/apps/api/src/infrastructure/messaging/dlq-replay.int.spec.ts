import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { RabbitMQContainer, type StartedRabbitMQContainer } from "@testcontainers/rabbitmq";
import { connect, type Channel, type ChannelModel } from "amqplib";
import { SpyLogger } from "@test/fakes/spy-logger";
import { replayDeadLetters } from "./dlq-replay";
import { InvalidMessageError, type IncomingMessage, type MessageHandler } from "./incoming-message";
import { connectRabbitMq } from "./rabbitmq-connection";
import { RabbitMqConsumer } from "./rabbitmq-consumer";
import { deadLetterQueueOf, Exchanges, type QueueDefinition } from "./topology";

/** Falha enquanto `failing` for true; guarda o que recebeu. */
class SwitchableHandler implements MessageHandler {
  readonly received: IncomingMessage[] = [];
  failing = true;

  constructor(private readonly error: () => Error) {}

  handle(message: IncomingMessage): Promise<void> {
    this.received.push(message);
    return this.failing ? Promise.reject(this.error()) : Promise.resolve();
  }
}

describe("replayDeadLetters (RabbitMQ)", () => {
  let container: StartedRabbitMQContainer;
  let inspector: ChannelModel;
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

  async function startConsumer(routingKey: string, handler: MessageHandler) {
    const definition: QueueDefinition = { queue: `test.${routingKey}`, bindings: [routingKey] };
    const logger = new SpyLogger();
    const connection = await connectRabbitMq({
      url: container.getAmqpUrl(),
      participants: [
        new RabbitMqConsumer(definition, handler, { prefetch: 5, maxRetries: 1, retryDelayMs: 50 }, logger),
      ],
      logger,
      initialMaxRetries: 0,
    });
    opened.push(connection);
    return definition.queue;
  }

  const publish = (routingKey: string, messageId: string) =>
    inspect.publish(Exchanges.Orders, routingKey, Buffer.from('{"ok":true}'), {
      messageId,
      headers: { "aggregate-id": "order-1" },
    });

  const dlqCount = async (queue: string) =>
    (await inspect.checkQueue(deadLetterQueueOf(queue))).messageCount;

  it("esgotou o retry: o dry-run só lista; o replay devolve com a key original e o retry zerado", async () => {
    const handler = new SwitchableHandler(() => new Error("gateway fora"));
    const queue = await startConsumer("order.replay", handler);

    publish("order.replay", "event-1");
    await vi.waitFor(async () => expect(await dlqCount(queue)).toBe(1), { timeout: 5000 });
    expect(handler.received).toHaveLength(2); // 1ª entrega + 1 retry

    const dry = await replayDeadLetters(inspector, { queue, limit: 10, dryRun: true });
    expect(dry).toMatchObject({ replayed: 0, kept: 1 });
    expect(dry.messages).toMatchObject([
      { messageId: "event-1", routingKey: "order.replay", aggregateId: "order-1", retries: 1 },
    ]);
    expect(await dlqCount(queue)).toBe(1);

    handler.failing = false; // a causa foi corrigida
    const report = await replayDeadLetters(inspector, { queue, limit: 10, dryRun: false });

    expect(report).toMatchObject({ replayed: 1, kept: 0 });
    await vi.waitFor(() => expect(handler.received).toHaveLength(3), { timeout: 5000 });
    expect(handler.received[2]).toMatchObject({ messageId: "event-1", routingKey: "order.replay" });
    expect(handler.received[2]?.headers["x-retry-count"]).toBeUndefined();
    expect(await dlqCount(queue)).toBe(0);
  });

  it("foi direto para a DLQ (sem retry): a key vem do x-death; respeita o --limit", async () => {
    const handler = new SwitchableHandler(() => new InvalidMessageError("payload inválido"));
    const queue = await startConsumer("order.invalid-replay", handler);

    publish("order.invalid-replay", "event-a");
    publish("order.invalid-replay", "event-b");
    await vi.waitFor(async () => expect(await dlqCount(queue)).toBe(2), { timeout: 5000 });

    handler.failing = false;
    const report = await replayDeadLetters(inspector, { queue, limit: 1, dryRun: false });

    expect(report).toMatchObject({ replayed: 1, kept: 0 });
    await vi.waitFor(() => expect(handler.received).toHaveLength(3), { timeout: 5000 });
    expect(handler.received[2]).toMatchObject({ messageId: "event-a", routingKey: "order.invalid-replay" });
    expect(await dlqCount(queue)).toBe(1); // a segunda ficou para a próxima rodada
  });

  it("sem routing key descobrível: fica na DLQ", async () => {
    const handler = new SwitchableHandler(() => new Error("x"));
    const queue = await startConsumer("order.unknown-key", handler);
    // Posta direto na DLQ, sem x-death nem x-original-routing-key.
    inspect.sendToQueue(deadLetterQueueOf(queue), Buffer.from("{}"), { messageId: "orphan" });
    await vi.waitFor(async () => expect(await dlqCount(queue)).toBe(1), { timeout: 5000 });

    const report = await replayDeadLetters(inspector, { queue, limit: 10, dryRun: false });

    expect(report).toMatchObject({ replayed: 0, kept: 1 });
    expect(report.messages).toMatchObject([{ messageId: "orphan", routingKey: null }]);
    expect(await dlqCount(queue)).toBe(1);
    expect(handler.received).toHaveLength(0);
  });

  it("fila inexistente: falha sem publicar nada", async () => {
    await expect(
      replayDeadLetters(inspector, { queue: "nao.existe", limit: 10, dryRun: false }),
    ).rejects.toThrow(/NOT_FOUND/);
  });
});
