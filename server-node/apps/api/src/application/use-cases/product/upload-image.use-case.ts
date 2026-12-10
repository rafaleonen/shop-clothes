import type { Readable } from "node:stream";
import type { IdGenerator } from "@/application/ports/id-generator";
import type { Store, StoredFile } from "@/application/ports/store";
import type { Either } from "@/core/either";
import { storeProductImage, type StoreProductImageError } from "./store-product-image";

export interface UploadImageInput {
  /** MIME type declarado pelo cliente (o `Content-Type` da parte do multipart). */
  contentType: string;
  /** O arquivo em stream, como chega da requisição: nunca é juntado em memória aqui. */
  file: Readable;
}

export type UploadImageError = StoreProductImageError;

/**
 * Sobe uma imagem de produto **antes** de o produto existir e devolve `{ key, url }`. O painel
 * manda a `url` no `imageUrl` do `CreateProduct` (ou do `UpdateProduct`). Mesmo stream, limite
 * e tipos do `UploadProductImage` (`storeProductImage`).
 *
 * Não toca no banco: a imagem não fica ligada a nada até alguém usar a URL. Lacuna conhecida:
 * uma imagem enviada e nunca usada fica órfã no bucket (faltaria uma limpeza periódica ou uma
 * regra de expiração no bucket para o que não foi ligado a um produto).
 */
export class UploadImage {
  constructor(
    private readonly store: Store,
    private readonly idGenerator: IdGenerator,
    private readonly maxBytes: number,
  ) {}

  execute(input: UploadImageInput): Promise<Either<UploadImageError, StoredFile>> {
    return storeProductImage(
      { store: this.store, idGenerator: this.idGenerator, maxBytes: this.maxBytes },
      input,
    );
  }
}
