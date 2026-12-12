import {
  Category,
  type CategoryProps,
} from "@/domain/entities/category.entity";
import { categoryName, slug } from "@test/helpers/value-objects";

/** Categoria já existente (via restore). Padrão: raiz "Camisetas". */
export function makeCategory(
  override: Partial<CategoryProps> = {},
  id = "category-1",
): Category {
  return Category.restore(id, {
    name: categoryName("Camisetas"),
    slug: slug("camisetas"),
    parentId: null,
    ...override,
  });
}
