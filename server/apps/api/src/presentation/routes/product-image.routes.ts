import type { FastifyRequest } from "fastify";
import type { FastifyPluginAsyncZod } from "fastify-type-provider-zod";
import type { ProductImageController } from "@/presentation/controllers/product-image.controller";
import type { AuthenticateHook } from "@/presentation/plugins/authenticate";
import {
  errorResponseSchema,
  validationErrorResponseSchema,
} from "@/presentation/schemas/error.schemas";
import {
  productIdParamsSchema,
  productSchema,
  uploadedImageSchema,
} from "@/presentation/schemas/product.schemas";

export interface ProductImageRoutesOptions {
  controller: ProductImageController;
  /** Exige um access token da audience `admin` (painel). */
  authenticateAdmin: AuthenticateHook;
}

/**
 * Upload de imagem de produto em `multipart/form-data` (campo `file`), só pelo painel:
 * - `POST /products/:id/image`: para um produto que já existe (grava a URL nele);
 * - `POST /product/images`: antes do cadastro; devolve `{ key, url }` para o `imageUrl` do
 *   `POST /products`.
 *
 * O corpo não passa pelo schema Zod (o validador não lê multipart): o @fastify/multipart
 * (registrado no `app.ts`, com o limite de tamanho) entrega o arquivo como stream, e a rota só o
 * separa da requisição para o controller. Tipo e tamanho são conferidos no caso de uso.
 */
export const productImageRoutes: FastifyPluginAsyncZod<ProductImageRoutesOptions> = async (
  app,
  { controller, authenticateAdmin },
) => {
  /** Só a primeira parte de arquivo; sem multipart, o controller responde 400. */
  const filePart = async (request: FastifyRequest) => {
    const data = request.isMultipart() ? await request.file() : undefined;
    return data && { fieldname: data.fieldname, mimetype: data.mimetype, stream: data.file };
  };

  app.post(
    "/product/images",
    {
      onRequest: authenticateAdmin,
      schema: {
        security: [{ bearerAuth: [] }],
        tags: ["products"],
        summary: "Envia uma imagem de produto antes do cadastro (multipart, campo `file`) (admin)",
        description:
          "Sobe o arquivo (webp, png ou jpeg) em stream para o storage e devolve a `url`, para " +
          "enviar no `imageUrl` do `POST /products`. Não liga a imagem a nenhum produto: uma " +
          "imagem nunca usada fica no storage.",
        consumes: ["multipart/form-data"],
        response: {
          201: uploadedImageSchema,
          400: validationErrorResponseSchema.describe("Sem arquivo no campo `file`"),
          401: errorResponseSchema,
          422: errorResponseSchema.describe("Tipo não aceito, imagem vazia ou acima do limite"),
        },
      },
    },
    async (request, reply) => controller.uploadStandalone(await filePart(request), reply),
  );

  app.post(
    "/products/:id/image",
    {
      onRequest: authenticateAdmin,
      schema: {
        security: [{ bearerAuth: [] }],
        tags: ["products"],
        summary: "Envia a imagem do produto (multipart, campo `file`: webp, png ou jpeg) (admin)",
        description:
          "Substitui a imagem atual: o arquivo vai em stream para o storage e o produto passa a " +
          "apontar para a URL nova. A imagem anterior não é apagada do storage.",
        consumes: ["multipart/form-data"],
        params: productIdParamsSchema,
        response: {
          200: productSchema,
          400: validationErrorResponseSchema.describe("Sem arquivo no campo `file`"),
          401: errorResponseSchema,
          404: errorResponseSchema.describe("Produto não encontrado"),
          422: errorResponseSchema.describe("Tipo não aceito, imagem vazia ou acima do limite"),
        },
      },
    },
    async (request, reply) => controller.upload(request.params, await filePart(request), reply),
  );
};
