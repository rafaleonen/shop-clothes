import type { FastifyReply } from "fastify";
import type { CreateCategory } from "@/application/use-cases/category/create-category.use-case";
import type { DeleteCategory } from "@/application/use-cases/category/delete-category.use-case";
import type { LoadCategories } from "@/application/use-cases/category/load-categories.use-case";
import type { LoadCategoryById } from "@/application/use-cases/category/load-category-by-id.use-case";
import type { LoadCategoryBySlug } from "@/application/use-cases/category/load-category-by-slug.use-case";
import type { UpdateCategory } from "@/application/use-cases/category/update-category.use-case";
import { handleDomainError } from "@/presentation/errors/error-handler";
import { CategoryPresenter } from "@/presentation/presenters/category.presenter";
import type {
  CategoryIdParams,
  CategorySlugParams,
  CreateCategoryBody,
  ListCategoriesQuery,
  UpdateCategoryBody,
} from "@/presentation/schemas/category.schemas";

export interface CategoryUseCases {
  create: CreateCategory;
  update: UpdateCategory;
  delete: DeleteCategory;
  list: LoadCategories;
  findById: LoadCategoryById;
  findBySlug: LoadCategoryBySlug;
}

/**
 * Traduz HTTP ↔ caso de uso.
 *
 * Recebe params, query e body **já validados** pelo schema Zod da rota (o `validatorCompiler`
 * roda antes do handler; entrada inválida nem chega aqui e vira 400 no error handler). Por
 * isso os métodos recebem os dados tipados, e não o `FastifyRequest`: o tipo do request depende
 * dos genéricos da instância (logger, type provider) e não precisa vazar para o controller.
 *
 * `left` vira resposta de erro pelo `kind` do DomainError (404, 409, 422).
 */
export class CategoryController {
  constructor(private readonly useCases: CategoryUseCases) {}

  async list({ parentId }: ListCategoriesQuery) {
    const categories = await this.useCases.list.execute(
      parentId === undefined
        ? {}
        : { parentId: parentId === "root" ? null : parentId },
    );
    return categories.map((category) => CategoryPresenter.toHttp(category));
  }

  async findById({ id }: CategoryIdParams, reply: FastifyReply) {
    const result = await this.useCases.findById.execute({ categoryId: id });
    if (result.isLeft()) return handleDomainError(result.value, reply);

    return CategoryPresenter.toHttp(result.value);
  }

  async findBySlug({ slug }: CategorySlugParams, reply: FastifyReply) {
    const result = await this.useCases.findBySlug.execute({ slug });
    if (result.isLeft()) return handleDomainError(result.value, reply);

    return CategoryPresenter.toHttp(result.value);
  }

  async create(
    { name, slug, parentId }: CreateCategoryBody,
    reply: FastifyReply,
  ) {
    const result = await this.useCases.create.execute({
      name,
      ...(slug !== undefined && { slug }),
      ...(parentId !== undefined && { parentId }),
    });
    if (result.isLeft()) return handleDomainError(result.value, reply);

    return reply.status(201).send(CategoryPresenter.toHttp(result.value));
  }

  async update(
    { id }: CategoryIdParams,
    { name, slug, parentId }: UpdateCategoryBody,
    reply: FastifyReply,
  ) {
    const result = await this.useCases.update.execute({
      categoryId: id,
      ...(name !== undefined && { name }),
      ...(slug !== undefined && { slug }),
      ...(parentId !== undefined && { parentId }),
    });
    if (result.isLeft()) return handleDomainError(result.value, reply);

    return CategoryPresenter.toHttp(result.value);
  }

  async delete({ id }: CategoryIdParams, reply: FastifyReply) {
    const result = await this.useCases.delete.execute({ categoryId: id });
    if (result.isLeft()) return handleDomainError(result.value, reply);

    return reply.status(204).send();
  }
}
