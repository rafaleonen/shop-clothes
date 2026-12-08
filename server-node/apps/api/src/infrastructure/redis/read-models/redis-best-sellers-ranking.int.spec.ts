import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  RedisContainer,
  type StartedRedisContainer,
} from "@testcontainers/redis";
import type { Redis } from "ioredis";
import type { Sale } from "@/application/ports/best-sellers-ranking";
import { createRedisClient } from "@/infrastructure/redis/redis-client";
import { RedisBestSellersRanking } from "@/infrastructure/redis/read-models/redis-best-sellers-ranking";

const DAY_MS = 24 * 60 * 60 * 1000;
const NOW = new Date("2026-12-08T15:00:00Z");
const daysAgo = (n: number) => new Date(NOW.getTime() - n * DAY_MS);

let seq = 0;
const sale = (
  items: Record<string, number>,
  soldAt: Date = NOW,
  eventId = `event-${++seq}`,
): Sale => ({
  eventId,
  soldAt,
  items: Object.entries(items).map(([productId, quantity]) => ({
    productId,
    quantity,
  })),
});

describe("RedisBestSellersRanking", () => {
  let container: StartedRedisContainer;
  let redis: Redis;
  let ranking: RedisBestSellersRanking;

  beforeAll(async () => {
    container = await new RedisContainer("redis:7-alpine").start();
    redis = createRedisClient({ url: container.getConnectionUrl() });
    await redis.connect();
  }, 60_000);

  afterAll(async () => {
    await redis.quit();
    await container.stop();
  });

  beforeEach(async () => {
    await redis.flushall();
    ranking = new RedisBestSellersRanking(redis);
  });

  it("ordena por unidades vendidas, do maior para o menor", async () => {
    await ranking.record(sale({ p1: 2, p2: 5 }));
    await ranking.record(sale({ p1: 1, p3: 1 }));

    expect(await ranking.top(10, NOW)).toEqual([
      { productId: "p2", unitsSold: 5 },
      { productId: "p1", unitsSold: 3 },
      { productId: "p3", unitsSold: 1 },
    ]);
  });

  it("respeita o limite", async () => {
    await ranking.record(sale({ p1: 3, p2: 2, p3: 1 }));

    const top = await ranking.top(2, NOW);
    expect(top.map((r) => r.productId)).toEqual(["p1", "p2"]);
  });

  it("limite zero devolve lista vazia", async () => {
    await ranking.record(sale({ p1: 1 }));
    expect(await ranking.top(0, NOW)).toEqual([]);
  });

  it("o mesmo evento entregue duas vezes conta uma vez só", async () => {
    expect(await ranking.record(sale({ p1: 2 }, NOW, "event-x"))).toBe(true);
    expect(await ranking.record(sale({ p1: 2 }, NOW, "event-x"))).toBe(false);

    expect(await ranking.top(10, NOW)).toEqual([
      { productId: "p1", unitsSold: 2 },
    ]);
  });

  it("grava a venda no dia do pagamento (UTC), não no dia em que foi processada", async () => {
    await ranking.record(sale({ p1: 4 }, daysAgo(2)));

    expect(
      await redis.zscore(RedisBestSellersRanking.dayKey(daysAgo(2)), "p1"),
    ).toBe("4");
    expect(await redis.exists(RedisBestSellersRanking.dayKey(NOW))).toBe(0);
  });

  it("soma os últimos 7 dias e ignora vendas mais antigas", async () => {
    await ranking.record(sale({ p1: 1 }, NOW));
    await ranking.record(sale({ p1: 1 }, daysAgo(6))); // último dia da janela
    await ranking.record(sale({ p2: 100 }, daysAgo(7))); // fora da janela

    expect(await ranking.top(10, NOW)).toEqual([
      { productId: "p1", unitsSold: 2 },
    ]);
  });

  it("a chave do dia expira sozinha depois de sair da janela", async () => {
    await ranking.record(sale({ p1: 1 }));

    const ttl = await redis.ttl(RedisBestSellersRanking.dayKey(NOW));
    expect(ttl).toBeGreaterThan(7 * 24 * 60 * 60);
    expect(ttl).toBeLessThanOrEqual(8 * 24 * 60 * 60);
  });

  it("a janela fica em cache: vendas novas aparecem quando o cache expira", async () => {
    await ranking.record(sale({ p1: 1 }));
    await ranking.top(10, NOW); // calcula e guarda a janela

    await ranking.record(sale({ p2: 5 }));
    expect((await ranking.top(10, NOW)).map((r) => r.productId)).toEqual([
      "p1",
    ]);

    await redis.del("bestsellers:window:7d:2026-12-08"); // simula o TTL do cache vencendo
    expect((await ranking.top(10, NOW)).map((r) => r.productId)).toEqual([
      "p2",
      "p1",
    ]);
  });

  it("janela configurável", async () => {
    ranking = new RedisBestSellersRanking(redis, { windowDays: 1 });
    await ranking.record(sale({ p1: 1 }, NOW));
    await ranking.record(sale({ p2: 9 }, daysAgo(1)));

    expect(await ranking.top(10, NOW)).toEqual([
      { productId: "p1", unitsSold: 1 },
    ]);
  });

  it("sem vendas, devolve lista vazia", async () => {
    expect(await ranking.top(10, NOW)).toEqual([]);
  });
});
