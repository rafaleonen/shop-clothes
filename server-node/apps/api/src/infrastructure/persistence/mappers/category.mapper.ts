import {
  Category,
  type CategoryProps,
} from "@/domain/entities/category.entity";
import type { categories } from "../drizzle/schema";
import { CategoryName } from "@/domain/value-objects/category-name.vo";
import { Slug } from "@/domain/value-objects/slug.vo";

/** Sem o vetor de busca (`categoryColumns`): o mapper não precisa dele. */
type CategoryRow = Omit<typeof categories.$inferSelect, "nameSearch">;
type NewCategoryRow = typeof categories.$inferInsert;

export const CategoryMapper = {
  toDomain(row: CategoryRow): Category {
    const props: CategoryProps = {
      parentId: row.parentId,
      name: CategoryName.restore(row.name),
      slug: Slug.restore(row.slug),
    };

    return Category.restore(row.id, props);
  },

  toPersistence(category: Category): NewCategoryRow {
    return {
      id: category.id,
      parentId: category.parentId,
      name: category.name.value,
      slug: category.slug.value,
    };
  },
};
