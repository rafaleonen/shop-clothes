import type { Clock } from "@/application/ports/clock";
import { left, right, type Either } from "@/core/either";
import type { Product } from "@/domain/entities/product.entity";
import { CategoryNotFoundError } from "@/domain/errors/category.errors";
import {
  ProductNotFoundError,
  type SkuAlreadyInUseError,
} from "@/domain/errors/product.errors";
import type { InvalidValueError } from "@/domain/errors/shared.errors";
import type { CategoryRepository } from "@/domain/repositories/category.repository";
import type { ProductRepository } from "@/domain/repositories/product.repository";
import { Money } from "@/domain/value-objects/money.vo";
import { ProductName } from "@/domain/value-objects/product-name.vo";

/**
 * Atualização parcial: campo ausente não muda. O SKU não muda (é a identidade do item nos
 * pedidos e no estoque). Sem delete: `active: false` tira de venda e mantém o histórico.
 */
export interface UpdateProductInput {
  productId: string;
  name?: string;
  description?: string;
  priceCents?: number;
  categoryId?: string;
  active?: boolean;
}

export type UpdateProductError =
  | ProductNotFoundError
  | InvalidValueError
  | CategoryNotFoundError
  | SkuAlreadyInUseError;

/** O preço novo vale para os próximos pedidos: os já feitos guardam o snapshot em order_items. */
export class UpdateProduct {
  constructor(
    private readonly products: ProductRepository,
    private readonly categories: CategoryRepository,
    private readonly clock: Clock,
  ) {}

  async execute(input: UpdateProductInput): Promise<Either<UpdateProductError, Product>> {
    const product = await this.products.findById(input.productId);
    if (!product) return left(new ProductNotFoundError(input.productId));

    const now = this.clock.now();

    if (input.name !== undefined) {
      const name = ProductName.of(input.name);
      if (name.isLeft()) return left(name.value);
      product.rename(name.value, now);
    }

    if (input.priceCents !== undefined) {
      const price = Money.fromCents(input.priceCents);
      if (price.isLeft()) return left(price.value);
      product.changePrice(price.value, now);
    }

    if (input.description !== undefined) {
      product.changeDescription(input.description.trim(), now);
    }

    if (input.categoryId !== undefined && input.categoryId !== product.categoryId) {
      if (!(await this.categories.findById(input.categoryId))) {
        return left(new CategoryNotFoundError(input.categoryId));
      }
      product.changeCategory(input.categoryId, now);
    }

    if (input.active === true) product.activate(now);
    if (input.active === false) product.deactivate(now);

    const updated = await this.products.update(product);
    if (updated.isLeft()) return left(updated.value);

    return right(product);
  }
}
