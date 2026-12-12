import type { BestSellersRanking } from "@/application/ports/best-sellers-ranking";
import type { Clock } from "@/application/ports/clock";
import type { ProductRepository } from "@/domain/repositories/product.repository";

export const POPULAR_PRODUCTS_DEFAULT_LIMIT = 10;
export const POPULAR_PRODUCTS_MAX_LIMIT = 50;

export interface GetPopularProductsInput {
  /** Já validado na borda (Zod): inteiro entre 1 e POPULAR_PRODUCTS_MAX_LIMIT. */
  limit?: number;
}

export interface PopularProductDto {
  productId: string;
  name: string;
  sku: string;
  priceCents: number;
  unitsSold: number;
}

/**
 * Produtos populares: o ranking dá os ids e as unidades; o catálogo dá os dados atuais.
 *
 * O ranking só guarda ids. Um produto pode ter sido desativado (ou apagado) depois
 * de vender bem, então busca um pouco além do limite e descarta os que não estão à venda.
 */
export class GetPopularProducts {
  constructor(
    private readonly ranking: BestSellersRanking,
    private readonly products: ProductRepository,
    private readonly clock: Clock,
  ) {}

  async execute(
    input: GetPopularProductsInput = {},
  ): Promise<PopularProductDto[]> {
    const limit = input.limit ?? POPULAR_PRODUCTS_DEFAULT_LIMIT;

    const ranked = await this.ranking.top(limit * 2, this.clock.now());
    if (ranked.length === 0) return [];

    const found = await this.products.findByIds(ranked.map((r) => r.productId));
    const byId = new Map(found.map((p) => [p.id, p]));

    const popular: PopularProductDto[] = [];
    // Percorre na ordem do ranking: findByIds não garante ordem.
    for (const { productId, unitsSold } of ranked) {
      const product = byId.get(productId);
      if (!product?.isActive) continue;

      popular.push({
        productId,
        name: product.name.value,
        sku: product.sku.value,
        priceCents: product.price.cents,
        unitsSold,
      });
      if (popular.length === limit) break;
    }
    return popular;
  }
}
