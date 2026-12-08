import type { Redis } from "ioredis";
import type {
  BestSellersRanking,
  RankedProduct,
  Sale,
} from "@/application/ports/best-sellers-ranking";

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Marca o evento como processado e soma as vendas numa operação só.
 * Script Lua roda atômico no Redis: ou faz tudo, ou nada. Sem isso, um crash
 * entre o SET NX e o ZINCRBY perderia a venda (ou contaria duas vezes, na outra ordem).
 *
 * KEYS[1] = chave de dedupe do evento   KEYS[2] = sorted set do dia
 * ARGV[1] = TTL da dedupe   ARGV[2] = TTL do dia   ARGV[3..] = productId, qtd, productId, qtd...
 */
const RECORD_SALE_SCRIPT = `
if not redis.call('SET', KEYS[1], '1', 'NX', 'EX', ARGV[1]) then
  return 0
end
for i = 3, #ARGV, 2 do
  redis.call('ZINCRBY', KEYS[2], ARGV[i + 1], ARGV[i])
end
redis.call('EXPIRE', KEYS[2], ARGV[2])
return 1
`;

export interface RedisBestSellersRankingOptions {
  /** Tamanho da janela do ranking, em dias. Padrão: 7 (a semana). */
  windowDays?: number;
  /** Por quanto tempo a união da janela fica em cache. Padrão: 5 min. */
  windowCacheTtlSeconds?: number;
}

/**
 * Ranking em sorted sets, um por dia (UTC):
 *
 *   bestsellers:day:2026-12-08       member = productId, score = unidades vendidas
 *   bestsellers:window:7d:2026-12-08 ZUNIONSTORE dos últimos 7 dias (cache curto)
 *   bestsellers:seen:{eventId}       dedupe do evento (at-least-once)
 *
 * Chaves por dia deixam a janela "andar" sozinha: cada dia expira depois de sair
 * dela, e a semana é só a soma dos dias. Vendas novas aparecem no ranking em até
 * `windowCacheTtlSeconds`.
 */
export class RedisBestSellersRanking implements BestSellersRanking {
  private readonly windowDays: number;
  private readonly windowCacheTtlSeconds: number;
  private readonly dayTtlSeconds: number;

  constructor(
    private readonly redis: Redis,
    options: RedisBestSellersRankingOptions = {},
  ) {
    this.windowDays = options.windowDays ?? 7;
    this.windowCacheTtlSeconds = options.windowCacheTtlSeconds ?? 300;
    // Um dia de folga: o dia mais antigo da janela ainda precisa existir.
    this.dayTtlSeconds = (this.windowDays + 1) * (DAY_MS / 1000);
  }

  static dayKey(date: Date): string {
    return `bestsellers:day:${RedisBestSellersRanking.day(date)}`;
  }

  async record(sale: Sale): Promise<boolean> {
    const args = sale.items.flatMap((item) => [
      item.productId,
      String(item.quantity),
    ]);

    const applied = await this.redis.eval(
      RECORD_SALE_SCRIPT,
      2,
      `bestsellers:seen:${sale.eventId}`,
      RedisBestSellersRanking.dayKey(sale.soldAt),
      // A dedupe vive tanto quanto o dia: depois disso, recontar não muda o ranking.
      String(this.dayTtlSeconds),
      String(this.dayTtlSeconds),
      ...args,
    );
    return applied === 1;
  }

  async top(limit: number, now: Date): Promise<RankedProduct[]> {
    // ZREVRANGE 0 -1 devolveria o ranking inteiro: limite <= 0 é "nada".
    if (limit <= 0) return [];

    const windowKey = `bestsellers:window:${this.windowDays}d:${RedisBestSellersRanking.day(now)}`;

    if (!(await this.redis.exists(windowKey))) {
      const dayKeys = Array.from({ length: this.windowDays }, (_, i) =>
        RedisBestSellersRanking.dayKey(new Date(now.getTime() - i * DAY_MS)),
      );
      // Soma os scores dos dias. Dias sem venda (chave inexistente) contam como vazios.
      // Duas requisições recalculando ao mesmo tempo chegam no mesmo resultado: inofensivo.
      await this.redis
        .multi()
        .zunionstore(windowKey, dayKeys.length, ...dayKeys)
        .expire(windowKey, this.windowCacheTtlSeconds)
        .exec();
    }

    // ["p1", "42", "p7", "30", ...]
    const flat = await this.redis.zrevrange(
      windowKey,
      0,
      limit - 1,
      "WITHSCORES",
    );

    const ranked: RankedProduct[] = [];
    for (let i = 0; i < flat.length; i += 2) {
      const [productId, score] = flat.slice(i, i + 2);
      if (productId === undefined || score === undefined) break;
      ranked.push({ productId, unitsSold: Number(score) });
    }
    return ranked;
  }

  /** "2026-12-08" em UTC: o dia não depende do fuso do servidor. */
  private static day(date: Date): string {
    return date.toISOString().slice(0, 10);
  }
}
