import type { Clock } from "@/application/ports/clock";
import type { IdGenerator } from "@/application/ports/id-generator";
import type { UnitOfWork } from "@/application/ports/unit-of-work";
import { combine, left, right, type Either } from "@/core/either";
import { Product } from "@/domain/entities/product.entity";
import { StockItem } from "@/domain/entities/stock-item.entity";
import { CategoryNotFoundError } from "@/domain/errors/category.errors";
import {
  type ProductNotFoundError,
  SkuAlreadyInUseError,
} from "@/domain/errors/product.errors";
import type { InvalidValueError } from "@/domain/errors/shared.errors";
import { ImageUrl } from "@/domain/value-objects/image-url.vo";
import { Money } from "@/domain/value-objects/money.vo";
import { ProductName } from "@/domain/value-objects/product-name.vo";
import { Sku } from "@/domain/value-objects/sku.vo";
import { StockLevel } from "@/domain/value-objects/stock-level.vo";

export interface CreateProductInput {
  categoryId: string;
  /** Normalizado em maiúsculas ("cam-001" → "CAM-001"). */
  sku: string;
  name: string;
  description?: string;
  /** Inteiro, em centavos. */
  priceCents: number;
  /**
   * URL http(s) de uma imagem já hospedada. Opcional: sem ela o produto nasce sem imagem, e o
   * arquivo pode ser enviado depois (`UploadProductImage`).
   */
  imageUrl?: string;
}

export type CreateProductError =
  | InvalidValueError
  | CategoryNotFoundError
  | SkuAlreadyInUseError
  | ProductNotFoundError;

/**
 * Cadastra um produto à venda, junto com o saldo de estoque zerado, na mesma transação.
 *
 * Sem a linha de `stock` o checkout não teria o que reservar: produto e saldo nascem juntos ou
 * nenhum dos dois. A entrada de mercadoria (on_hand) é outro caso de uso (ajuste de estoque).
 */
export class CreateProduct {
  constructor(
    private readonly unitOfWork: UnitOfWork,
    private readonly idGenerator: IdGenerator,
    private readonly clock: Clock,
  ) {}

  async execute(input: CreateProductInput): Promise<Either<CreateProductError, Product>> {
    const props = combine({
      sku: Sku.of(input.sku),
      name: ProductName.of(input.name),
      price: Money.fromCents(input.priceCents),
    });
    if (props.isLeft()) return left(props.value);
    const { sku, name, price } = props.value;

    const imageUrl = input.imageUrl === undefined ? right(null) : ImageUrl.of(input.imageUrl);
    if (imageUrl.isLeft()) return left(imageUrl.value);

    return this.unitOfWork.run(
      async ({ categories, products, stock }): Promise<Either<CreateProductError, Product>> => {
        if (!(await categories.findById(input.categoryId))) {
          return left(new CategoryNotFoundError(input.categoryId));
        }
        // Checagem antecipada; a concorrente é barrada pelo unique no create.
        if (await products.findBySku(sku)) {
          return left(new SkuAlreadyInUseError(sku.value));
        }

        const product = Product.create(this.idGenerator.generate(), {
          categoryId: input.categoryId,
          sku,
          name,
          description: input.description ?? "",
          price,
          imageUrl: imageUrl.value,
          now: this.clock.now(),
        });
        const created = await products.create(product);
        if (created.isLeft()) return left(created.value);

        // O id do saldo é o do produto (PK de `stock` é product_id).
        const stockCreated = await stock.create(
          StockItem.create(product.id, {
            productId: product.id,
            initialOnHand: StockLevel.zero(),
          }),
        );
        if (stockCreated.isLeft()) return left(stockCreated.value);

        return right(product);
      },
    );
  }
}
