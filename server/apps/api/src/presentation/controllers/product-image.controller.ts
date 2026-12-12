import type { Readable } from "node:stream";
import type { FastifyReply } from "fastify";
import type { UploadImage } from "@/application/use-cases/product/upload-image.use-case";
import type { UploadProductImage } from "@/application/use-cases/product/upload-product-image.use-case";
import { handleDomainError } from "@/presentation/errors/error-handler";
import { ProductPresenter } from "@/presentation/presenters/product.presenter";
import type { ProductIdParams } from "@/presentation/schemas/product.schemas";

export interface ProductImageUseCases {
  /** Para um produto que já existe: grava a URL nele. */
  upload: UploadProductImage;
  /** Antes do cadastro: só sobe e devolve `{ key, url }`. */
  uploadStandalone: UploadImage;
}

/**
 * O arquivo do multipart, já separado da requisição pela rota: o controller não conhece o
 * `FastifyRequest` nem o @fastify/multipart, só o stream e o tipo declarado.
 */
export interface ImageFilePart {
  /** Campo do formulário em que o arquivo veio. */
  fieldname: string;
  /** `Content-Type` da parte (o tipo declarado pelo cliente). */
  mimetype: string;
  /** Conteúdo ainda chegando: é repassado ao caso de uso sem ser lido aqui. */
  stream: Readable;
}

/** Nome do campo do formulário que leva a imagem. */
export const IMAGE_FIELD = "file";

/**
 * Upload de imagem de produto (painel), sempre em stream. Duas formas: para um produto que já
 * existe (`upload`, devolve o produto com o `imageUrl` novo) ou antes do cadastro
 * (`uploadStandalone`, devolve `{ key, url }` para ir no `imageUrl` do `POST /products`).
 * `left` vira resposta pelo `kind` (404, 422).
 */
export class ProductImageController {
  constructor(private readonly useCases: ProductImageUseCases) {}

  async upload({ id }: ProductIdParams, file: ImageFilePart | undefined, reply: FastifyReply) {
    if (!isImageField(file)) return missingFile(file, reply);

    const result = await this.useCases.upload.execute({
      productId: id,
      contentType: file.mimetype,
      file: file.stream,
    });
    if (result.isLeft()) return handleDomainError(result.value, reply);

    return ProductPresenter.toHttp(result.value);
  }

  async uploadStandalone(file: ImageFilePart | undefined, reply: FastifyReply) {
    if (!isImageField(file)) return missingFile(file, reply);

    const result = await this.useCases.uploadStandalone.execute({
      contentType: file.mimetype,
      file: file.stream,
    });
    if (result.isLeft()) return handleDomainError(result.value, reply);

    const { key, url } = result.value;
    return reply.status(201).send({ key, url });
  }
}

function isImageField(file: ImageFilePart | undefined): file is ImageFilePart {
  return file?.fieldname === IMAGE_FIELD;
}

/** Sem arquivo no campo esperado: mesmo 400 da validação de schema (não chega ao caso de uso). */
function missingFile(file: ImageFilePart | undefined, reply: FastifyReply) {
  file?.stream.resume(); // arquivo em outro campo: descarta, para o corpo terminar de chegar
  return reply.status(400).send({
    code: "VALIDATION_ERROR",
    message: "Dados inválidos.",
    location: "body",
    issues: [{ field: IMAGE_FIELD, message: "envie a imagem no campo `file` (multipart/form-data)" }],
  });
}
