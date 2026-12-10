import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  CategoryInUseError,
  CategoryNotFoundError,
  SlugAlreadyInUseError,
} from "@/domain/errors/category.errors";
import { DrizzleProductRepository } from "./drizzle-product.repository";
import { makeProduct } from "@test/factories/make-product";
import { makeCategory } from "@test/factories/make-category";
import { expectLeft, expectRight } from "@test/helpers/either";
import { startTestDatabase, type TestDatabase } from "@test/helpers/postgres";
import { categoryName, slug } from "@test/helpers/value-objects";
import { DrizzleCategoryRepository } from "./drizzle-category.repository";

const ROOT_ID = "00000000-0000-4000-8000-000000000001";
const CHILD_ID = "00000000-0000-4000-8000-000000000002";
const OTHER_ID = "00000000-0000-4000-8000-000000000003";
const MISSING_ID = "00000000-0000-4000-8000-0000000000ff";

const root = () =>
  makeCategory({ name: categoryName("Roupas"), slug: slug("roupas") }, ROOT_ID);
const child = (
  override: Parameters<typeof makeCategory>[0] = {},
  id = CHILD_ID,
) =>
  makeCategory(
    {
      name: categoryName("Camisetas"),
      slug: slug("camisetas"),
      parentId: ROOT_ID,
      ...override,
    },
    id,
  );

describe("DrizzleCategoryRepository", () => {
  let database: TestDatabase;
  let repository: DrizzleCategoryRepository;

  beforeAll(async () => {
    database = await startTestDatabase();
    repository = new DrizzleCategoryRepository(database.db);
  }, 120_000);

  afterAll(async () => {
    await database.stop();
  });

  beforeEach(async () => {
    await database.truncate();
  });

  describe("create / findById", () => {
    it("grava e lê a categoria com os mesmos dados", async () => {
      expectRight(await repository.create(root()));
      expectRight(await repository.create(child()));

      const found = await repository.findById(CHILD_ID);

      expect(found?.id).toBe(CHILD_ID);
      expect(found?.name.value).toBe("Camisetas");
      expect(found?.slug.value).toBe("camisetas");
      expect(found?.parentId).toBe(ROOT_ID);
    });

    it("devolve null quando a categoria não existe", async () => {
      expect(await repository.findById(MISSING_ID)).toBeNull();
    });

    it("slug repetido devolve SlugAlreadyInUseError e não grava", async () => {
      expectRight(await repository.create(root()));

      const error = expectLeft(
        await repository.create(
          makeCategory(
            { name: categoryName("Outra"), slug: slug("roupas") },
            OTHER_ID,
          ),
        ),
      );

      expect(error).toBeInstanceOf(SlugAlreadyInUseError);
      expect(error).toMatchObject({ code: "slug_already_in_use" });
      expect(await repository.findById(OTHER_ID)).toBeNull();
    });

    it("pai inexistente devolve CategoryNotFoundError e não grava", async () => {
      const error = expectLeft(
        await repository.create(child({ parentId: MISSING_ID })),
      );

      expect(error).toBeInstanceOf(CategoryNotFoundError);
      expect(await repository.findById(CHILD_ID)).toBeNull();
    });
  });

  describe("findBySlug", () => {
    it("encontra pelo slug", async () => {
      expectRight(await repository.create(root()));

      expect((await repository.findBySlug("roupas"))?.id).toBe(ROOT_ID);
    });

    it("devolve null quando nenhum slug bate", async () => {
      expectRight(await repository.create(root()));

      expect(await repository.findBySlug("calcas")).toBeNull();
    });
  });

  describe("findChildren", () => {
    beforeEach(async () => {
      expectRight(await repository.create(root()));
      expectRight(
        await repository.create(
          makeCategory(
            { name: categoryName("Acessórios"), slug: slug("acessorios") },
            OTHER_ID,
          ),
        ),
      );
      expectRight(await repository.create(child()));
      expectRight(
        await repository.create(
          child(
            { name: categoryName("Bermudas"), slug: slug("bermudas") },
            "00000000-0000-4000-8000-000000000004",
          ),
        ),
      );
    });

    it("null devolve só as raízes, ordenadas por nome", async () => {
      const roots = await repository.findChildren(null);

      expect(roots.map((c) => c.name.value)).toEqual(["Acessórios", "Roupas"]);
    });

    it("devolve as filhas diretas, ordenadas por nome", async () => {
      const children = await repository.findChildren(ROOT_ID);

      expect(children.map((c) => c.name.value)).toEqual([
        "Bermudas",
        "Camisetas",
      ]);
    });

    it("categoria sem filhas devolve lista vazia", async () => {
      expect(await repository.findChildren(CHILD_ID)).toEqual([]);
    });
  });

  describe("update", () => {
    it("grava nome, slug e pai novos", async () => {
      expectRight(await repository.create(root()));
      expectRight(await repository.create(child()));

      expectRight(
        await repository.update(
          child({
            name: categoryName("Camisas"),
            slug: slug("camisas"),
            parentId: null,
          }),
        ),
      );

      const found = await repository.findById(CHILD_ID);
      expect(found?.name.value).toBe("Camisas");
      expect(found?.slug.value).toBe("camisas");
      expect(found?.parentId).toBeNull();
    });

    it("manter o próprio slug não conflita", async () => {
      expectRight(await repository.create(root()));

      expectRight(
        await repository.update(
          makeCategory(
            { name: categoryName("Vestuário"), slug: slug("roupas") },
            ROOT_ID,
          ),
        ),
      );

      expect((await repository.findById(ROOT_ID))?.name.value).toBe(
        "Vestuário",
      );
    });

    it("slug de outra categoria devolve SlugAlreadyInUseError e não altera", async () => {
      expectRight(await repository.create(root()));
      expectRight(await repository.create(child()));

      const error = expectLeft(
        await repository.update(child({ slug: slug("roupas") })),
      );

      expect(error).toBeInstanceOf(SlugAlreadyInUseError);
      expect((await repository.findById(CHILD_ID))?.slug.value).toBe(
        "camisetas",
      );
    });

    it("categoria inexistente não cria nada", async () => {
      expectRight(await repository.update(root()));

      expect(await repository.findById(ROOT_ID)).toBeNull();
    });
  });

  describe("find", () => {
    it("devolve todas, ordenadas por nome", async () => {
      expectRight(await repository.create(root()));
      expectRight(await repository.create(child()));

      const all = await repository.find();

      expect(all.map((c) => c.name.value)).toEqual(["Camisetas", "Roupas"]);
    });
  });

  describe("findAncestorIds", () => {
    const GRANDCHILD_ID = "00000000-0000-4000-8000-000000000004";

    beforeEach(async () => {
      expectRight(await repository.create(root()));
      expectRight(await repository.create(child()));
      expectRight(
        await repository.create(
          makeCategory(
            {
              name: categoryName("Manga longa"),
              slug: slug("manga-longa"),
              parentId: CHILD_ID,
            },
            GRANDCHILD_ID,
          ),
        ),
      );
    });

    it("devolve os ancestrais do pai direto até a raiz", async () => {
      expect(await repository.findAncestorIds(GRANDCHILD_ID)).toEqual([
        CHILD_ID,
        ROOT_ID,
      ]);
    });

    it("raiz ou inexistente devolve lista vazia", async () => {
      expect(await repository.findAncestorIds(ROOT_ID)).toEqual([]);
      expect(await repository.findAncestorIds(MISSING_ID)).toEqual([]);
    });
  });

  describe("delete", () => {
    it("apaga uma categoria sem filhas nem produtos", async () => {
      expectRight(await repository.create(root()));

      expectRight(await repository.delete(ROOT_ID));

      expect(await repository.findById(ROOT_ID)).toBeNull();
    });

    it("com filhas devolve CategoryInUseError(children) e não apaga", async () => {
      expectRight(await repository.create(root()));
      expectRight(await repository.create(child()));

      const error = expectLeft(await repository.delete(ROOT_ID));

      expect(error).toBeInstanceOf(CategoryInUseError);
      expect(error).toMatchObject({ reason: "children" });
      expect(await repository.findById(ROOT_ID)).not.toBeNull();
    });

    it("com produtos devolve CategoryInUseError(products) e não apaga", async () => {
      expectRight(await repository.create(root()));
      expectRight(
        await new DrizzleProductRepository(database.db).create(
          makeProduct(
            { categoryId: ROOT_ID },
            "00000000-0000-4000-8000-0000000000a1",
          ),
        ),
      );

      const error = expectLeft(await repository.delete(ROOT_ID));

      expect(error).toMatchObject({ reason: "products" });
      expect(await repository.findById(ROOT_ID)).not.toBeNull();
    });

    it("inexistente não faz nada", async () => {
      expectRight(await repository.delete(MISSING_ID));
    });
  });
});
