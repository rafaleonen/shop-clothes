import type { IdGenerator } from "@/application/ports/id-generator";
import { combine, left, right, type Either } from "@/core/either";
import { Category } from "@/domain/entities/category.entity";
import {
  CategoryNotFoundError,
  SlugAlreadyInUseError,
} from "@/domain/errors/category.errors";
import type { InvalidValueError } from "@/domain/errors/shared.errors";
import type { CategoryRepository } from "@/domain/repositories/category.repository";
import { CategoryName } from "@/domain/value-objects/category-name.vo";
import { Slug } from "@/domain/value-objects/slug.vo";

export interface CreateCategoryInput {
  name: string;
  /** Opcional: sem ele, o slug é gerado do nome ("Camisetas Básicas" → "camisetas-basicas"). */
  slug?: string;
  /** null ou ausente = categoria raiz. */
  parentId?: string | null;
}

export type CreateCategoryError =
  | InvalidValueError
  | SlugAlreadyInUseError
  | CategoryNotFoundError;

export class CreateCategory {
  constructor(
    private readonly categories: CategoryRepository,
    private readonly idGenerator: IdGenerator,
  ) {}

  async execute(
    input: CreateCategoryInput,
  ): Promise<Either<CreateCategoryError, Category>> {
    const props = combine({
      name: CategoryName.of(input.name),
      slug: input.slug === undefined ? Slug.fromText(input.name) : Slug.of(input.slug),
    });
    if (props.isLeft()) return left(props.value);
    const { name, slug } = props.value;

    const parentId = input.parentId ?? null;
    if (parentId !== null && !(await this.categories.findById(parentId))) {
      return left(new CategoryNotFoundError(parentId));
    }

    // Checagem antecipada para a resposta comum; a concorrente é barrada pelo unique no create.
    if (await this.categories.findBySlug(slug.value)) {
      return left(new SlugAlreadyInUseError(slug.value));
    }

    const category = Category.create(this.idGenerator.generate(), {
      name,
      slug,
      parentId,
    });

    const created = await this.categories.create(category);
    if (created.isLeft()) return left(created.value);

    return right(category);
  }
}
