import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  RedisContainer,
  type StartedRedisContainer,
} from "@testcontainers/redis";
import type { Redis } from "ioredis";
import type { Cart } from "@/domain/entities/cart.entity";
import { createRedisClient } from "@/infrastructure/redis/redis-client";
import { RedisCartRepository } from "@/infrastructure/redis/repositories/redis-cart.repository";
import { makeCart, makeCartLines } from "@test/factories/make-cart";
import { quantity } from "@test/helpers/value-objects";

const TTL_SECONDS = 3600;

/** Lê o carrinho como pares simples, para comparar sem depender de instâncias. */
const linesOf = (cart: Cart | null) =>
  cart?.lines.map((l) => [l.productId, l.quantity.value]) ?? null;

describe("RedisCartRepository", () => {
  let container: StartedRedisContainer;
  let redis: Redis;
  let repository: RedisCartRepository;

  beforeAll(async () => {
    container = await new RedisContainer("redis:7-alpine").start();
    redis = createRedisClient({ url: container.getConnectionUrl() });
    await redis.connect();
    repository = new RedisCartRepository(redis, TTL_SECONDS);
  }, 60_000);

  afterAll(async () => {
    await redis.quit();
    await container.stop();
  });

  beforeEach(async () => {
    await redis.flushall();
  });

  it("devolve null quando o usuário não tem carrinho", async () => {
    expect(await repository.findByUserId("user-1")).toBeNull();
  });

  it("grava e lê o carrinho com as mesmas linhas", async () => {
    const cart = makeCart({
      lines: makeCartLines([
        ["p1", 2],
        ["p2", 5],
      ]),
    });

    await repository.create(cart);
    const found = await repository.findByUserId("user-1");

    expect(found?.userId).toBe("user-1");
    expect(linesOf(found)).toEqual(
      expect.arrayContaining([
        ["p1", 2],
        ["p2", 5],
      ]),
    );
    expect(found?.lines).toHaveLength(2);
  });

  it("grava no formato hash cart:{userId} → { productId: quantidade }", async () => {
    await repository.create(makeCart({ lines: makeCartLines([["p1", 3]]) }));

    expect(await redis.hgetall("cart:user-1")).toEqual({ p1: "3" });
  });

  it("define o TTL ao gravar", async () => {
    await repository.create(makeCart());

    const ttl = await redis.ttl("cart:user-1");
    expect(ttl).toBeGreaterThan(0);
    expect(ttl).toBeLessThanOrEqual(TTL_SECONDS);
  });

  it("renova o TTL a cada atualização", async () => {
    await repository.create(makeCart());
    await redis.expire("cart:user-1", 10); // simula o tempo passando

    await repository.update(makeCart());

    expect(await redis.ttl("cart:user-1")).toBeGreaterThan(10);
  });

  it("update reflete adição, troca de quantidade e remoção de linhas", async () => {
    const cart = makeCart({
      lines: makeCartLines([
        ["p1", 1],
        ["p2", 1],
      ]),
    });
    await repository.create(cart);

    cart.addItem("p3", quantity(4));
    cart.changeQuantity("p1", quantity(9));
    cart.removeItem("p2");
    await repository.update(cart);

    expect(await redis.hgetall("cart:user-1")).toEqual({ p1: "9", p3: "4" });
  });

  it("carrinho que ficou vazio é apagado do Redis", async () => {
    const cart = makeCart();
    await repository.create(cart);

    cart.clear();
    await repository.update(cart);

    expect(await redis.exists("cart:user-1")).toBe(0);
    expect(await repository.findByUserId("user-1")).toBeNull();
  });

  it("delete apaga o carrinho", async () => {
    await repository.create(makeCart());

    await repository.delete("user-1");

    expect(await repository.findByUserId("user-1")).toBeNull();
  });

  it("delete de carrinho inexistente não é erro", async () => {
    await expect(repository.delete("user-1")).resolves.toBeUndefined();
  });

  it("carrinhos de usuários diferentes não se misturam", async () => {
    await repository.create(
      makeCart({ lines: makeCartLines([["p1", 1]]) }, "user-1"),
    );
    await repository.create(
      makeCart({ lines: makeCartLines([["p2", 2]]) }, "user-2"),
    );

    expect(linesOf(await repository.findByUserId("user-1"))).toEqual([
      ["p1", 1],
    ]);
    expect(linesOf(await repository.findByUserId("user-2"))).toEqual([
      ["p2", 2],
    ]);
  });
});
