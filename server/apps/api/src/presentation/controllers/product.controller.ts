import type { FastifyReply } from "fastify";
import type { CreateProduct } from "@/application/use-cases/product/create-product.use-case";
import type { LoadProductById } from "@/application/use-cases/product/load-product-by-id.use-case";
import type { LoadProductBySku } from "@/application/use-cases/product/load-product-by-sku.use-case";
import type { LoadProducts } from "@/application/use-cases/product/load-products.use-case";
import type { UpdateProduct } from "@/application/use-cases/product/update-product.use-case";
import { handleDomainError } from "@/presentation/errors/error-handler";
import { presentPage } from "@/presentation/presenters/page.presenter";
import { ProductPresenter } from "@/presentation/presenters/product.presenter";
import type {
  CreateProductBody,
  ListProductsQuery,
  ProductIdParams,
  ProductSkuParams,
  UpdateProductBody,
} from "@/presentation/schemas/product.schemas";

export interface ProductUseCases {
  create: CreateProduct;
  update: UpdateProduct;
  list: LoadProducts;
  findById: LoadProductById;
  findBySku: LoadProductBySku;
}

/**
 * Traduz HTTP ↔ caso de uso. Recebe params, query e body já validados pelo schema da rota;
 * `left` vira resposta de erro pelo `kind` do DomainError (404, 409, 422).
 */
export class ProductController {
  constructor(private readonly useCases: ProductUseCases) {}

  /** Catálogo da loja: só os produtos à venda. */
  async list({ categoryId, search, loadStock, cursor, pageSize }: ListProductsQuery) {
    const products = await this.useCases.list.execute({
      pageSize,
      ...(loadStock !== undefined && { loadStock }),
      ...(cursor !== undefined && { cursor }),
      ...(categoryId !== undefined && { categoryId }),
      ...(search !== undefined && { search }),
    });
    return presentPage(products, pageSize, (item) => ProductPresenter.toCatalogListHttp(item));
  }

  async findById({ id }: ProductIdParams, reply: FastifyReply) {
    const result = await this.useCases.findById.execute({ productId: id });
    if (result.isLeft()) return handleDomainError(result.value, reply);

    return ProductPresenter.toCatalogHttp(result.value);
  }

  async findBySku({ sku }: ProductSkuParams, reply: FastifyReply) {
    const result = await this.useCases.findBySku.execute({ sku });
    if (result.isLeft()) return handleDomainError(result.value, reply);

    return ProductPresenter.toCatalogHttp(result.value);
  }

  async create(body: CreateProductBody, reply: FastifyReply) {
    const { description, imageUrl, ...rest } = body;
    const result = await this.useCases.create.execute({
      ...rest,
      ...(description !== undefined && { description }),
      ...(imageUrl !== undefined && { imageUrl }),
    });
    if (result.isLeft()) return handleDomainError(result.value, reply);

    return reply.status(201).send(ProductPresenter.toHttp(result.value));
  }

  async update({ id }: ProductIdParams, body: UpdateProductBody, reply: FastifyReply) {
    const { name, description, priceCents, categoryId, active, imageUrl } = body;
    const result = await this.useCases.update.execute({
      productId: id,
      ...(name !== undefined && { name }),
      ...(description !== undefined && { description }),
      ...(priceCents !== undefined && { priceCents }),
      ...(categoryId !== undefined && { categoryId }),
      ...(active !== undefined && { active }),
      ...(imageUrl !== undefined && { imageUrl }),
    });
    if (result.isLeft()) return handleDomainError(result.value, reply);

    return ProductPresenter.toHttp(result.value);
  }
}
