import { Redis } from "ioredis";

export interface RedisClientOptions {
  url: string;
}

/**
 * Cria a conexão com o Redis. Uma só por processo, compartilhada por todos os
 * adaptadores (carrinho, idempotência, ranking...).
 *
 * Recebe valores primitivos, NÃO o objeto Config, como o createPinoInstance.
 *
 * - `lazyConnect`: não conecta no construtor. O main chama `connect()` no boot,
 *   então um Redis fora do ar derruba a inicialização em vez de falhar só na
 *   primeira requisição.
 * - `maxRetriesPerRequest`: se o Redis cair, o comando falha depois de algumas
 *   tentativas em vez de deixar a requisição pendurada para sempre.
 */
export function createRedisClient({ url }: RedisClientOptions): Redis {
  return new Redis(url, {
    lazyConnect: true,
    maxRetriesPerRequest: 3,
  });
}
