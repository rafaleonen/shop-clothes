import type {
  BestSellersRanking,
  RankedProduct,
  Sale,
} from "@/application/ports/best-sellers-ranking";

/**
 * Ranking em memória, sem janela de tempo: soma tudo que foi registrado.
 * Para testar casos de uso; a janela por dia é testada no adaptador Redis.
 */
export class InMemoryBestSellersRanking implements BestSellersRanking {
  readonly sales: Sale[] = [];
  readonly topCalls: { limit: number; now: Date }[] = [];
  private readonly seen = new Set<string>();
  private readonly units = new Map<string, number>();

  /** Atalho para montar um ranking pronto: seed({ p1: 10, p2: 5 }). */
  seed(unitsByProduct: Record<string, number>): this {
    for (const [productId, units] of Object.entries(unitsByProduct)) {
      this.units.set(productId, units);
    }
    return this;
  }

  record(sale: Sale): Promise<boolean> {
    if (this.seen.has(sale.eventId)) return Promise.resolve(false);
    this.seen.add(sale.eventId);
    this.sales.push(sale);
    for (const { productId, quantity } of sale.items) {
      this.units.set(productId, (this.units.get(productId) ?? 0) + quantity);
    }
    return Promise.resolve(true);
  }

  top(limit: number, now: Date): Promise<RankedProduct[]> {
    this.topCalls.push({ limit, now });
    const ranked = [...this.units.entries()]
      .map(([productId, unitsSold]) => ({ productId, unitsSold }))
      .sort((a, b) => b.unitsSold - a.unitsSold)
      .slice(0, Math.max(limit, 0));
    return Promise.resolve(ranked);
  }
}
