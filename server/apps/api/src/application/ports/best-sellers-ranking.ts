/**
 * Ranking de produtos mais vendidos (projeção / read model).
 *
 * Não é domínio: não há invariante, é uma visão derivada dos pedidos pagos,
 * montada só para exibir "produtos populares". Alimentada pelo evento order.paid.
 */

export interface SoldItem {
  readonly productId: string;
  readonly quantity: number;
}

export interface Sale {
  /** Id do evento que originou a venda: chave de idempotência. */
  readonly eventId: string;
  /** Quando a venda aconteceu (paidAt do evento): define o dia em que ela conta. */
  readonly soldAt: Date;
  readonly items: readonly SoldItem[];
}

export interface RankedProduct {
  readonly productId: string;
  readonly unitsSold: number;
}

export interface BestSellersRanking {
  /**
   * Soma as unidades vendidas ao ranking.
   * Idempotente pelo eventId: devolve false se o evento já tinha sido contado
   * (a entrega do RabbitMQ é at-least-once).
   */
  record(sale: Sale): Promise<boolean>;

  /** Os mais vendidos na janela que termina em `now`, do maior para o menor. */
  top(limit: number, now: Date): Promise<RankedProduct[]>;
}
