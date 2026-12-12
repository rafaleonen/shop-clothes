import { AggregateRoot } from "@/core/aggregate-root";
import { left, right, type Either } from "@/core/either";
import type { CategoryName } from "@/domain/value-objects/category-name.vo";
import type { Slug } from "@/domain/value-objects/slug.vo";
import { InvalidCategoryParentError } from "@/domain/errors/category.errors";

export interface CategoryProps {
  name: CategoryName;
  slug: Slug; // único: quem garante é o caso de uso + índice unique no banco
  parentId: string | null; // null = categoria raiz
}

export class Category extends AggregateRoot<CategoryProps> {
  private constructor(id: string, props: CategoryProps) {
    super(id, props);
  }

  // Não falha: nome e slug já chegam válidos. O id é novo, então não pode ser igual ao parentId.
  static create(id: string, props: CategoryProps): Category {
    return new Category(id, props);
  }

  /** Reconstrói a partir do banco, sem validar. */
  static restore(id: string, props: CategoryProps): Category {
    return new Category(id, props);
  }

  get name(): CategoryName {
    return this.props.name;
  }

  get slug(): Slug {
    return this.props.slug;
  }

  get parentId(): string | null {
    return this.props.parentId;
  }

  get isRoot(): boolean {
    return this.props.parentId === null;
  }

  rename(name: CategoryName): void {
    this.props.name = name;
  }

  changeSlug(slug: Slug): void {
    this.props.slug = slug;
  }

  /**
   * Move para dentro de outra categoria (ou para a raiz, com null).
   * Aqui só dá para barrar a categoria virar pai de si mesma. Ciclos mais longos
   * (A → B → A) dependem da árvore inteira: use o CategoryHierarchyService.
   */
  moveTo(parentId: string | null): Either<InvalidCategoryParentError, void> {
    if (parentId === this.id) {
      return left(new InvalidCategoryParentError(this.id, parentId));
    }
    this.props.parentId = parentId;
    return right(undefined);
  }
}
