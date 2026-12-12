import { beforeEach, describe, expect, it } from "vitest";
import { makeProduct } from "@test/factories/make-product";
import { FixedClock } from "@test/fakes/fixed-clock";
import { InMemoryBestSellersRanking } from "@test/fakes/in-memory-best-sellers-ranking";
import { InMemoryProductRepository } from "@test/repositories/in-memory-product.repository";
import { money, productName, sku } from "@test/helpers/value-objects";
import {
  GetPopularProducts,
  POPULAR_PRODUCTS_DEFAULT_LIMIT,
} from "./get-popular-products.use-case";

const NOW = new Date("2026-12-08T15:00:00Z");

const product = (id: string, active = true) =>
  makeProduct(
    {
      name: productName(`Produto ${id}`),
      sku: sku(`SKU-${id.toUpperCase()}`),
      price: money(1000),
      active,
    },
    id,
  );

describe("GetPopularProducts", () => {
  let ranking: InMemoryBestSellersRanking;
  let products: InMemoryProductRepository;
  let sut: GetPopularProducts;

  beforeEach(() => {
    ranking = new InMemoryBestSellersRanking();
    products = new InMemoryProductRepository();
    sut = new GetPopularProducts(ranking, products, new FixedClock(NOW));
  });

  it("devolve os produtos na ordem do ranking, com os dados do catálogo", async () => {
    // Inseridos fora de ordem: findByIds não garante a ordem do ranking.
    products = new InMemoryProductRepository([
      product("p3"),
      product("p1"),
      product("p2"),
    ]);
    sut = new GetPopularProducts(ranking, products, new FixedClock(NOW));
    ranking.seed({ p1: 5, p2: 30, p3: 12 });

    const result = await sut.execute({ limit: 3 });

    expect(result).toEqual([
      {
        productId: "p2",
        name: "Produto p2",
        sku: "SKU-P2",
        priceCents: 1000,
        unitsSold: 30,
      },
      {
        productId: "p3",
        name: "Produto p3",
        sku: "SKU-P3",
        priceCents: 1000,
        unitsSold: 12,
      },
      {
        productId: "p1",
        name: "Produto p1",
        sku: "SKU-P1",
        priceCents: 1000,
        unitsSold: 5,
      },
    ]);
  });

  it("consulta o ranking com a hora do relógio", async () => {
    await sut.execute({ limit: 3 });
    expect(ranking.topCalls[0]?.now).toBe(NOW);
  });

  it("usa o limite padrão quando não é informado", async () => {
    await sut.execute();
    expect(ranking.topCalls[0]?.limit).toBe(POPULAR_PRODUCTS_DEFAULT_LIMIT * 2);
  });

  it("pula produtos inativos ou apagados e completa com os seguintes", async () => {
    await products.create(product("p1", false)); // inativo
    await products.create(product("p3"));
    await products.create(product("p4"));
    ranking.seed({ p1: 50, p2: 40, p3: 30, p4: 20 }); // p2 não existe mais

    const result = await sut.execute({ limit: 2 });

    expect(result.map((p) => p.productId)).toEqual(["p3", "p4"]);
  });

  it("respeita o limite mesmo com mais produtos no ranking", async () => {
    for (const id of ["p1", "p2", "p3"]) await products.create(product(id));
    ranking.seed({ p1: 3, p2: 2, p3: 1 });

    const result = await sut.execute({ limit: 2 });

    expect(result.map((p) => p.productId)).toEqual(["p1", "p2"]);
  });

  it("devolve lista vazia quando ainda não há vendas", async () => {
    await products.create(product("p1"));
    expect(await sut.execute()).toEqual([]);
  });
});
