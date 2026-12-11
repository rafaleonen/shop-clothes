import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { describe, expect, it } from "vitest";
import { ids, makeProductListItem, makeCategory, makePage } from "../test/fixtures";
import { renderRoutes } from "../test/render";
import { api, server } from "../test/server";
import { CatalogPage } from "./catalog";

const categories = [
  makeCategory(),
  makeCategory({ id: ids.category2, name: "Camisetas", slug: "camisetas" }),
  makeCategory({ id: "00000000-0000-4000-8000-000000000203", name: "Corrida", slug: "corrida", parentId: ids.category }),
];

function renderCatalog(path = "/catalog") {
  return renderRoutes(
    [
      { path: "/catalog", element: <CatalogPage /> },
      { path: "/products/:id", element: <p>Detalhe</p> },
    ],
    path,
  );
}

/** Registra as requisições de produtos para conferir filtro e cursor. */
function productsHandler(pages: Record<string, ReturnType<typeof makePage>>) {
  const requests: URLSearchParams[] = [];
  server.use(
    http.get(api("/categories"), () => HttpResponse.json(categories)),
    http.get(api("/products"), ({ request }) => {
      const params = new URL(request.url).searchParams;
      requests.push(params);
      return HttpResponse.json(pages[params.get("cursor") ?? ""] ?? makePage([]));
    }),
  );
  return requests;
}

describe("CatalogPage", () => {
  it("lista os produtos com link para o detalhe, categoria e estoque", async () => {
    productsHandler({
      "": makePage([
        makeProductListItem(),
        makeProductListItem({
          id: ids.product2,
          name: "Camiseta Neon",
          categoryId: ids.category2,
          category: { id: ids.category2, name: "Camisetas", slug: "camisetas" },
          inStock: false,
        }),
      ]),
    });
    renderCatalog();

    expect(screen.getByLabelText("Carregando produtos")).toBeInTheDocument();
    const link = await screen.findByRole("link", { name: /Tênis Volt Runner/ });
    expect(link).toHaveAttribute("href", `/products/${ids.product}`);
    expect(within(link).getByText("Em estoque")).toBeInTheDocument();
    const soldOut = screen.getByRole("link", { name: /Camiseta Neon/ });
    expect(within(soldOut).getByText("Esgotado")).toBeInTheDocument();
    expect(await within(soldOut).findByText("Camisetas")).toBeInTheDocument();
  });

  it("filtra só por categorias raiz e grava o filtro na URL", async () => {
    const requests = productsHandler({ "": makePage([makeProductListItem()]) });
    const { router } = renderCatalog();
    const filters = screen.getByRole("group", { name: "Filtrar por categoria" });

    await userEvent.click(await within(filters).findByRole("button", { name: "Camisetas" }));

    expect(within(filters).queryByRole("button", { name: "Corrida" })).not.toBeInTheDocument();
    expect(router.state.location.search).toBe(`?category=${ids.category2}`);
    await screen.findByRole("link", { name: /Tênis Volt Runner/ });
    expect(requests.at(-1)?.get("categoryId")).toBe(ids.category2);
    expect(requests.at(-1)?.has("loadStock")).toBe(false); // só do painel: a loja daria 401
    expect(requests.at(-1)?.get("pageSize")).toBe("12");
  });

  it("abre já filtrado pelo parâmetro da URL", async () => {
    const requests = productsHandler({ "": makePage([]) });
    renderCatalog(`/catalog?category=${ids.category}`);

    expect(await screen.findByText("Nenhum produto nesta categoria.")).toBeInTheDocument();
    expect(requests[0]?.get("categoryId")).toBe(ids.category);
  });

  it("carrega a próxima página pelo cursor", async () => {
    const requests = productsHandler({
      "": makePage([makeProductListItem()], "c2"),
      c2: makePage([makeProductListItem({ id: ids.product2, name: "Camiseta Neon" })]),
    });
    renderCatalog();

    await userEvent.click(await screen.findByRole("button", { name: "Carregar mais" }));

    expect(await screen.findByRole("link", { name: /Camiseta Neon/ })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Tênis Volt Runner/ })).toBeInTheDocument();
    expect(requests.at(-1)?.get("cursor")).toBe("c2");
    expect(screen.queryByRole("button", { name: "Carregar mais" })).not.toBeInTheDocument();
  });

  it("erro na listagem permite tentar de novo", async () => {
    let calls = 0;
    server.use(
      http.get(api("/categories"), () => HttpResponse.json(categories)),
      http.get(api("/products"), () => {
        calls += 1;
        return calls === 1
          ? HttpResponse.json({ code: "INTERNAL", message: "x" }, { status: 500 })
          : HttpResponse.json(makePage([makeProductListItem()]));
      }),
    );
    renderCatalog();

    await userEvent.click(await screen.findByRole("button", { name: "Tentar de novo" }));

    expect(await screen.findByRole("link", { name: /Tênis Volt Runner/ })).toBeInTheDocument();
  });
});
