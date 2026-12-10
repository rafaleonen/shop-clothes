import type { Readable } from "node:stream";
import type { Clock } from "@/application/ports/clock";
import type { IdGenerator } from "@/application/ports/id-generator";
import type { Store } from "@/application/ports/store";
import { left, right, type Either } from "@/core/either";
import type { Product } from "@/domain/entities/product.entity";
import type { CategoryNotFoundError } from "@/domain/errors/category.errors";
import { ProductNotFoundError, type SkuAlreadyInUseError } from "@/domain/errors/product.errors";
import type { ProductRepository } from "@/domain/repositories/product.repository";
import { ImageUrl } from "@/domain/value-objects/image-url.vo";
import {
  rejectProductImage,
  storeProductImage,
  type StoreProductImageError,
} from "./store-product-image";

export interface UploadProductImageInput {
  productId: string;
  /** MIME type declarado pelo cliente (o `Content-Type` da parte do multipart). */
  contentType: string;
  /** O arquivo em stream, como chega da requisição: nunca é juntado em memória aqui. */
  file: Readable;
}

export type UploadProductImageError =
  | ProductNotFoundError
  | StoreProductImageError
  // Do `products.update`: não acontecem só trocando a imagem, mas fazem parte do contrato.
  | CategoryNotFoundError
  | SkuAlreadyInUseError;

/**
 * Sobe a imagem de um produto que já existe e grava a URL nele (`changeImage`). O envio em
 * stream, o limite de tamanho e os tipos aceitos são do `storeProductImage`.
 *
 * Para enviar a imagem antes do cadastro, o caminho é o `UploadImage` (`POST /product/images`),
 * e a URL vai no `CreateProduct`.
 *
 * Lacunas conhecidas: a imagem anterior não é apagada do storage, e se o `products.update`
 * falhar depois do upload a imagem nova fica órfã (faltaria uma limpeza periódica).
 */
export class UploadProductImage {
  constructor(
    private readonly products: ProductRepository,
    private readonly store: Store,
    private readonly idGenerator: IdGenerator,
    private readonly clock: Clock,
    private readonly maxBytes: number,
  ) {}

  async execute(
    input: UploadProductImageInput,
  ): Promise<Either<UploadProductImageError, Product>> {
    const product = await this.products.findById(input.productId);
    if (!product) return rejectProductImage(input.file, new ProductNotFoundError(input.productId));

    const stored = await storeProductImage(
      { store: this.store, idGenerator: this.idGenerator, maxBytes: this.maxBytes },
      input,
    );
    if (stored.isLeft()) return left(stored.value);

    // A URL vem do nosso adaptador: inválida aqui é configuração errada (S3_PUBLIC_URL), não
    // entrada do usuário.
    const imageUrl = ImageUrl.of(stored.value.url);
    if (imageUrl.isLeft()) {
      throw new Error(`Store devolveu uma URL inválida: ${stored.value.url}`);
    }

    product.changeImage(imageUrl.value, this.clock.now());
    const updated = await this.products.update(product);
    if (updated.isLeft()) return left(updated.value);

    return right(product);
  }
}
