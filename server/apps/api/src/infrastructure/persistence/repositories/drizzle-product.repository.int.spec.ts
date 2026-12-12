import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { CategoryNotFoundError } from "@/domain/errors/category.errors";
import { SkuAlreadyInUseError } from "@/domain/errors/product.errors";
import { makeCategory } from "@test/factories/make-category";
import { makeProduct } from "@test/factories/make-product";
import { makeStockItem } from "@test/factories/make-stock-item";
import { expectLeft, expectRight } from "@test/helpers/either";
import { startTestDatabase, type TestDatabase } from "@test/helpers/postgres";
import {
  categoryName,
  imageUrl,
  money,
  productName,
  quantity,
  sku,
  slug,
  stockLevel,
} from "@test/helpers/value-objects";
import { DrizzleCategoryRepository } from "./drizzle-category.repository";
import { DrizzleProductRepository } from "./drizzle-product.repository";
import { DrizzleStockRepository } from "./drizzle-stock.repository";

const CATEGORY_ID = "00000000-0000-4000-8000-000000000001";
const OTHER_CATEGORY_ID = "00000000-0000-4000-8000-000000000002";
const MISSING_CATEGORY_ID = "00000000-0000-4000-8000-0000000000fe";
const SHIRT_ID = "00000000-0000-4000-8000-000000000011";
const PANTS_ID = "00000000-0000-4000-8000-000000000012";
const MISSING_ID = "00000000-0000-4000-8000-0000000000ff";

const CREATED_AT = new Date("2026-01-01T10:00:00Z");
const FIRST_PAGE = { pageSize: 10 };

const shirt = (override: Parameters<typeof makeProduct>[0] = {}) =>
  makeProduct({ categoryId: CATEGORY_ID, ...override }, SHIRT_ID);
const pants = (override: Parameters<typeof makeProduct>[0] = {}) =>
  makeProduct(
    {
      categoryId: CATEGORY_ID,
      sku: sku("CAL-001"),
      name: productName("Calça Jeans"),
      price: money(15990),
      ...override,
    },
    PANTS_ID,
  );

describe("DrizzleProductRepository", () => {
  let database: TestDatabase;
  let repository: DrizzleProductRepository;

  beforeAll(async () => {
    database = await startTestDatabase();
    repository = new DrizzleProductRepository(database.db);
  }, 120_000);

  afterAll(async () => {
    await database.stop();
  });

  beforeEach(async () => {
    await database.truncate();
    const categories = new DrizzleCategoryRepository(database.db);
    expectRight(await categories.create(makeCategory({}, CATEGORY_ID)));
    expectRight(
      await categories.create(
        makeCategory(
          { name: categoryName("Calças"), slug: slug("calcas") },
          OTHER_CATEGORY_ID,
        ),
      ),
    );
  });

  describe("create / findById", () => {
    it("grava e lê o produto com os mesmos dados", async () => {
      expectRight(
        await repository.create(
          shirt({
            active: false,
            updatedAt: new Date("2026-01-02T10:00:00.123Z"),
          }),
        ),
      );

      const found = await repository.findById(SHIRT_ID);

      expect(found?.id).toBe(SHIRT_ID);
      expect(found?.categoryId).toBe(CATEGORY_ID);
      expect(found?.sku.value).toBe("CAM-001");
      expect(found?.name.value).toBe("Camiseta Básica");
      expect(found?.description).toBe("Camiseta de algodão");
      expect(found?.price.cents).toBe(4990);
      expect(found?.isActive).toBe(false);
      expect(found?.createdAt).toEqual(CREATED_AT);
      expect(found?.updatedAt).toEqual(new Date("2026-01-02T10:00:00.123Z"));
    });

    it("preço acima de 2^31 centavos (bigint) volta como número exato", async () => {
      expectRight(
        await repository.create(shirt({ price: money(3_000_000_000) })),
      );

      expect((await repository.findById(SHIRT_ID))?.price.cents).toBe(
        3_000_000_000,
      );
    });

    it("grava e lê a imagem; sem imagem volta null", async () => {
      const url = "http://localhost:4566/shop-products/products/img-1.webp";
      expectRight(await repository.create(shirt({ imageUrl: imageUrl(url) })));
      expectRight(await repository.create(pants()));

      expect((await repository.findById(SHIRT_ID))?.imageUrl?.value).toBe(url);
      expect((await repository.findById(PANTS_ID))?.imageUrl).toBeNull();
    });

    it("devolve null quando o produto não existe", async () => {
      expect(await repository.findById(MISSING_ID)).toBeNull();
    });

    it("SKU repetido devolve SkuAlreadyInUseError e não grava", async () => {
      expectRight(await repository.create(shirt()));

      const error = expectLeft(
        await repository.create(pants({ sku: sku("CAM-001") })),
      );

      expect(error).toBeInstanceOf(SkuAlreadyInUseError);
      expect(error).toMatchObject({ code: "sku_already_in_use" });
      expect(await repository.findById(PANTS_ID)).toBeNull();
    });

    it("categoria inexistente devolve CategoryNotFoundError e não grava", async () => {
      const error = expectLeft(
        await repository.create(shirt({ categoryId: MISSING_CATEGORY_ID })),
      );

      expect(error).toBeInstanceOf(CategoryNotFoundError);
      expect(error).toMatchObject({ code: "category_not_found" });
      expect(await repository.findById(SHIRT_ID)).toBeNull();
    });
  });

  describe("findByIds", () => {
    beforeEach(async () => {
      expectRight(await repository.create(shirt()));
      expectRight(await repository.create(pants()));
    });

    it("lista vazia devolve lista vazia", async () => {
      expect(await repository.findByIds([])).toEqual([]);
    });

    it("devolve os produtos pedidos, sem repetir e ignorando os inexistentes", async () => {
      const found = await repository.findByIds([
        SHIRT_ID,
        PANTS_ID,
        SHIRT_ID,
        MISSING_ID,
      ]);

      expect(found.map((p) => p.id).sort()).toEqual([SHIRT_ID, PANTS_ID]);
    });

    it("só ids inexistentes devolve lista vazia", async () => {
      expect(await repository.findByIds([MISSING_ID])).toEqual([]);
    });
  });

  describe("find", () => {
    beforeEach(async () => {
      expectRight(await repository.create(shirt()));
      expectRight(await repository.create(pants({ categoryId: OTHER_CATEGORY_ID })));
      expectRight(
        await repository.create(
          makeProduct(
            { categoryId: CATEGORY_ID, sku: sku("ANT-001"), name: productName("Antiga"), active: false },
            MISSING_ID,
          ),
        ),
      );
    });

    const ids = (page: { items: readonly { product: { id: string } }[] }) =>
      page.items.map((item) => item.product.id);

    it("só os ativos, ordenados por nome", async () => {
      const found = await repository.find({ onlyActive: true }, FIRST_PAGE);

      expect(ids(found)).toEqual([PANTS_ID, SHIRT_ID]);
      expect(found.nextCursor).toBeNull();
    });

    it("inclui os inativos quando onlyActive é false", async () => {
      const found = await repository.find({ onlyActive: false }, FIRST_PAGE);

      expect(ids(found)).toEqual([MISSING_ID, PANTS_ID, SHIRT_ID]);
    });

    it("filtra pela categoria", async () => {
      const found = await repository.find({ categoryId: CATEGORY_ID, onlyActive: false }, FIRST_PAGE);

      expect(ids(found)).toEqual([MISSING_ID, SHIRT_ID]);
    });

    it("keyset: a próxima página começa depois do (nome, id) do cursor", async () => {
      const first = await repository.find({ onlyActive: false }, { pageSize: 2 });
      expect(ids(first)).toEqual([MISSING_ID, PANTS_ID]);
      expect(first.nextCursor).toEqual({ name: "Calça Jeans", id: PANTS_ID });

      const after = first.nextCursor!;
      const second = await repository.find({ onlyActive: false }, { after, pageSize: 2 });
      expect(ids(second)).toEqual([SHIRT_ID]);
      expect(second.nextCursor).toBeNull();
    });

    it("nome repetido: o id desempata, sem repetir nem pular", async () => {
      const twinId = "00000000-0000-4000-8000-000000000010"; // menor que SHIRT_ID
      expectRight(
        await repository.create(
          makeProduct(
            { categoryId: CATEGORY_ID, sku: sku("CAM-002"), name: productName("Camiseta Básica") },
            twinId,
          ),
        ),
      );

      const first = await repository.find({ onlyActive: true }, { pageSize: 2 });
      const after = first.nextCursor!;
      const second = await repository.find({ onlyActive: true }, { after, pageSize: 2 });

      expect([...ids(first), ...ids(second)]).toEqual([PANTS_ID, twinId, SHIRT_ID]);
    });

    it("um produto criado antes do cursor não aparece de novo na página seguinte", async () => {
      const first = await repository.find({ onlyActive: false }, { pageSize: 2 });
      expectRight(
        await repository.create(
          makeProduct(
            { categoryId: CATEGORY_ID, sku: sku("AAA-001"), name: productName("Agasalho") },
            "00000000-0000-4000-8000-000000000019",
          ),
        ),
      );

      const after = first.nextCursor!;
      const second = await repository.find({ onlyActive: false }, { after, pageSize: 2 });
      expect(ids(second)).toEqual([SHIRT_ID]); // com OFFSET viria PANTS_ID de novo
    });

    it("cada produto vem com a sua categoria (LEFT JOIN)", async () => {
      const found = await repository.find({ onlyActive: true }, FIRST_PAGE);

      expect(found.items.map((item) => item.category)).toEqual([
        { id: OTHER_CATEGORY_ID, name: "Calças", slug: "calcas" },
        { id: CATEGORY_ID, name: "Camisetas", slug: "camisetas" },
      ]);
    });

    describe("withStock (LEFT JOIN no estoque)", () => {
      beforeEach(async () => {
        const stock = new DrizzleStockRepository(database.db);
        // Camiseta: 2 físicos, 1 reservado; Antiga (inativa): com saldo; Calça: sem linha.
        expectRight(
          await stock.create(
            makeStockItem({ onHand: stockLevel(2), reserved: stockLevel(1) }, SHIRT_ID),
          ),
        );
        expectRight(await stock.create(makeStockItem({}, MISSING_ID)));
      });

      it("sem withStock: inStock (pelo LEFT JOIN) sem as quantidades", async () => {
        const found = await repository.find({ onlyActive: false }, FIRST_PAGE);

        expect(found.items.map((item) => [item.product.id, item.inStock])).toEqual([
          [MISSING_ID, false], // inativa, com saldo
          [PANTS_ID, false], // sem linha em stock
          [SHIRT_ID, true],
        ]);
        expect(found.items.every((item) => !("stock" in item))).toBe(true);
      });

      it("stock com físico, reservado e disponível; inStock só à venda e com disponível > 0", async () => {
        const found = await repository.find({ onlyActive: false, withStock: true }, FIRST_PAGE);

        expect(found.items.map((item) => [item.product.id, item.stock, item.inStock])).toEqual([
          [MISSING_ID, { onHand: 10, reserved: 0, available: 10 }, false], // inativa, com saldo
          [PANTS_ID, null, false], // sem linha em stock: o LEFT JOIN mantém o produto
          [SHIRT_ID, { onHand: 2, reserved: 1, available: 1 }, true],
        ]);
      });

      it("o que sobrou do físico está reservado → false", async () => {
        const stock = new DrizzleStockRepository(database.db);
        const item = (await stock.findByProduct(SHIRT_ID))!;
        expectRight(item.writeOff(quantity(1), CREATED_AT)); // físico 1, reservado 1
        expectRight(await stock.update(item));

        const found = await repository.find({ onlyActive: true, withStock: true }, FIRST_PAGE);

        expect(found.items.find((i) => i.product.id === SHIRT_ID)).toMatchObject({
          stock: { onHand: 1, reserved: 1, available: 0 },
          inStock: false,
        });
      });

      it("combina com a busca e a paginação", async () => {
        const found = await repository.find(
          { onlyActive: true, withStock: true, search: "camis" },
          { pageSize: 1 },
        );

        expect(found.items.map((item) => [item.product.id, item.inStock])).toEqual([
          [SHIRT_ID, true],
        ]);
        expect(found.nextCursor).toBeNull();
      });
    });

    describe("search (full-text)", () => {
      const search = async (term: string, onlyActive = false) =>
        ids(await repository.find({ onlyActive, search: term }, FIRST_PAGE));

      it.each([
        ["nome do produto", "jeans", [PANTS_ID]],
        ["prefixo, sem diferenciar maiúsculas", "CAMI BÁS", [SHIRT_ID]],
        // A "Antiga" só entra pelo nome da categoria ("Camisetas").
        ["nome da categoria", "camisetas", [MISSING_ID, SHIRT_ID]],
        ["radical: o plural do produto encontra pelo nome e pela categoria", "calças", [PANTS_ID]],
        ["stopword ignorada", "calça de", [PANTS_ID]],
        ["o SKU não entra na busca de produtos", "CAM-001", []],
        ["palavras em campos diferentes não se somam", "jeans camisetas", []],
        ["sem resultado", "moletom", []],
        ["sem nada pesquisável: não filtra", "--", [MISSING_ID, PANTS_ID, SHIRT_ID]],
      ])("%s (%j)", async (_, term, expected) => {
        expect(await search(term)).toEqual(expected);
      });

      it("combina com onlyActive e categoryId", async () => {
        expect(await search("camisetas", true)).toEqual([SHIRT_ID]);
        expect(
          ids(
            await repository.find(
              { onlyActive: false, categoryId: OTHER_CATEGORY_ID, search: "camisetas" },
              FIRST_PAGE,
            ),
          ),
        ).toEqual([]);
      });

      it("pagina pelo cursor dentro da busca", async () => {
        const first = await repository.find(
          { onlyActive: false, search: "camisetas" },
          { pageSize: 1 },
        );
        expect(ids(first)).toEqual([MISSING_ID]);

        const second = await repository.find(
          { onlyActive: false, search: "camisetas" },
          { after: first.nextCursor!, pageSize: 1 },
        );
        expect(ids(second)).toEqual([SHIRT_ID]);
        expect(second.nextCursor).toBeNull();
      });
    });

    it("categoria sem produtos devolve página vazia", async () => {
      expect(
        await repository.find({ categoryId: MISSING_CATEGORY_ID, onlyActive: true }, FIRST_PAGE),
      ).toEqual({ items: [], nextCursor: null });
    });
  });

  describe("findBySku", () => {
    it("encontra pelo SKU normalizado", async () => {
      expectRight(await repository.create(shirt()));

      expect((await repository.findBySku(sku("cam-001")))?.id).toBe(SHIRT_ID);
    });

    it("devolve null quando nenhum SKU bate", async () => {
      expectRight(await repository.create(shirt()));

      expect(await repository.findBySku(sku("CAM-999"))).toBeNull();
    });
  });

  describe("update", () => {
    it.each([
      ["troca a imagem", "https://cdn.example.com/img-2.webp"],
      ["remove a imagem", null],
    ])("%s", async (_, after) => {
      expectRight(
        await repository.create(shirt({ imageUrl: imageUrl("https://cdn.example.com/img-1.webp") })),
      );

      expectRight(
        await repository.update(shirt({ imageUrl: after === null ? null : imageUrl(after) })),
      );

      expect((await repository.findById(SHIRT_ID))?.imageUrl?.value ?? null).toBe(after);
    });

    it("grava as alterações e mantém o createdAt original", async () => {
      expectRight(await repository.create(shirt()));

      expectRight(
        await repository.update(
          shirt({
            categoryId: OTHER_CATEGORY_ID,
            sku: sku("CAM-002"),
            name: productName("Camiseta Premium"),
            description: "",
            price: money(7990),
            active: false,
            createdAt: new Date("2030-01-01T00:00:00Z"), // ignorado pelo SET
            updatedAt: new Date("2026-02-01T10:00:00Z"),
          }),
        ),
      );

      const found = await repository.findById(SHIRT_ID);
      expect(found?.categoryId).toBe(OTHER_CATEGORY_ID);
      expect(found?.sku.value).toBe("CAM-002");
      expect(found?.name.value).toBe("Camiseta Premium");
      expect(found?.description).toBe("");
      expect(found?.price.cents).toBe(7990);
      expect(found?.isActive).toBe(false);
      expect(found?.createdAt).toEqual(CREATED_AT);
      expect(found?.updatedAt).toEqual(new Date("2026-02-01T10:00:00Z"));
    });

    it("SKU de outro produto devolve SkuAlreadyInUseError e não altera", async () => {
      expectRight(await repository.create(shirt()));
      expectRight(await repository.create(pants()));

      const error = expectLeft(
        await repository.update(
          pants({ sku: sku("CAM-001"), price: money(1) }),
        ),
      );

      expect(error).toBeInstanceOf(SkuAlreadyInUseError);
      const found = await repository.findById(PANTS_ID);
      expect(found?.sku.value).toBe("CAL-001");
      expect(found?.price.cents).toBe(15990);
    });

    it("categoria inexistente devolve CategoryNotFoundError e não altera", async () => {
      expectRight(await repository.create(shirt()));

      const error = expectLeft(
        await repository.update(shirt({ categoryId: MISSING_CATEGORY_ID })),
      );

      expect(error).toBeInstanceOf(CategoryNotFoundError);
      expect((await repository.findById(SHIRT_ID))?.categoryId).toBe(
        CATEGORY_ID,
      );
    });

    it("produto inexistente não cria nada", async () => {
      expectRight(await repository.update(shirt()));

      expect(await repository.findById(SHIRT_ID)).toBeNull();
    });
  });
});
