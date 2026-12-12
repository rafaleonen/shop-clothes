import type { Redis } from "ioredis";
import type { Deduplicator } from "@/notifications/deduplicator";

/** Idempotência no Redis: a chave existe enquanto o TTL não vence (padrão 7 dias, como a inbox da api). */
export class RedisDeduplicator implements Deduplicator {
  constructor(
    private readonly redis: Pick<Redis, "exists" | "set">,
    private readonly ttlSeconds: number,
  ) {}

  async wasSent(key: string): Promise<boolean> {
    return (await this.redis.exists(key)) > 0;
  }

  async markSent(key: string): Promise<void> {
    await this.redis.set(key, new Date().toISOString(), "EX", this.ttlSeconds);
  }
}
