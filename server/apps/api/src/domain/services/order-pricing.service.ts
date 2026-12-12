import { left, right, type Either } from "@/core/either";
import type { Cart } from "@/domain/entities/cart.entity";
import { OrderItem } from "@/domain/entities/order-item.entity";
import type { Product } from "@/domain/entities/product.entity";
import { EmptyCartError } from "@/domain/errors/cart.errors";
import {
  ProductNotFoundError,
  ProductUnavailableError,
} from "@/domain/errors/product.errors";
import type { CartLine } from "@/domain/value-objects/cart-line.vo";
import { OrderLines } from "@/domain/value-objects/order-lines.vo";

export type PriceCartError =
  EmptyCartError | ProductNotFoundError | ProductUnavailableError;

/**
 * Checkout: transforma as linhas do carrinho em itens de pedido, copiando do produto
 * o preço atual, o nome e o SKU (snapshot). Envolve Cart, Product e Order, por isso
 * não cabe em nenhum dos três.
 *
 * Puro: o caso de uso carrega os produtos do carrinho e passa aqui.
 */
export class OrderPricingService {
  /**
   * @param products os produtos das linhas do carrinho (produtos a mais são ignorados).
   * @param newItemId gera o id de cada OrderItem (vem da porta de ids da application).
   */
  price(
    cart: Cart,
    products: readonly Product[],
    newItemId: () => string,
  ): Either<PriceCartError, OrderLines> {
    if (cart.isEmpty) return left(new EmptyCartError());

    const byId = new Map(products.map((p) => [p.id, p]));

    // Valida todas as linhas antes de montar qualquer item.
    const priced: { product: Product; line: CartLine }[] = [];
    for (const line of cart.lines) {
      const product = byId.get(line.productId);
      if (!product) return left(new ProductNotFoundError(line.productId));
      if (!product.isActive) {
        return left(new ProductUnavailableError(line.productId));
      }
      priced.push({ product, line });
    }

    const items = priced.map(({ product, line }) =>
      OrderItem.create(newItemId(), {
        productId: product.id,
        productName: product.name,
        sku: product.sku,
        unitPrice: product.price,
        quantity: line.quantity,
      }),
    );

    // Carrinho não vazio e sem produto repetido (garantia do CartLines): não tem como falhar.
    const lines = OrderLines.of(items);
    if (lines.isLeft()) {
      throw new RangeError(
        `Carrinho gerou itens de pedido inválidos: ${lines.value.message}`,
      );
    }
    return right(lines.value);
  }
}
