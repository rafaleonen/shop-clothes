import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { describe, expect, it } from "vitest";
import { ids, makeProductListItem, makeCategory, makePage, makeStockLevel } from "../test/fixtures";
import { renderRoutes } from "../test/render";
import { api, server } from "../test/server";
import { AdminProductsPage } from "./admin-products";

const tenis = makeProductListItem();
const camiseta = makeProductListItem({
  id: ids.product2,
  name: "Camiseta Neon",
  sku: "CAMISETA-NEON",
  priceCents: 12900,
  categoryId: ids.category2,
});
const product = (n: number) =>
  makeProductListItem({ id: `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`, name: `Produto ${n}` });

/**
 * API do painel: categorias, estoque (5 un. do tênis, 0 da camiseta, 3 dos demais) e
 * produtos por cursor ("" = primeira). Registra as requisições de produtos e estoque.
 */
function productsApi(pages: Record<string, ReturnType<typeof makePage>>) {
  const requests: URLSearchParams[] = [];
  const stockRequests: string[] = [];
  server.use(
    http.get(api("/categories"), () =>
      HttpResponse.json([makeCategory(), makeCategory({ id: ids.category2, name: "Camisetas", slug: "camisetas" })]),
    ),
    http.get(api("/stock"), ({ request }) => {
      const productIds = new URL(request.url).searchParams.get("productIds") ?? "";
      stockRequests.push(productIds);
      return HttpResponse.json(
        productIds.split(",").map((productId) =>
          makeStockLevel({
            productId,
            onHand: productId === ids.product ? 5 : productId === ids.product2 ? 0 : 3,
          }),
        ),
      );
    }),
    http.get(api("/products"), ({ request }) => {
      const params = new URL(request.url).searchParams;
      requests.push(params);
      return HttpResponse.json(pages[params.get("cursor") ?? ""] ?? makePage([]));
    }),
  );
  return { requests, stockRequests };
}

function renderProducts(path = "/admin/products") {
  return renderRoutes(
    [
      { path: "/admin/products", element: <AdminProductsPage /> },
      { path: "/admin/products/:id", element: <p>Formulário</p> },
    ],
    path,
  );
}

const rows = () => within(screen.getByRole("table")).getAllByRole("row").slice(1);
const row = (name: string) => screen.getByText(name).closest("tr") as HTMLElement;
const searchBox = () => screen.getByRole("searchbox", { name: "Buscar produto" });

describe("AdminProductsPage", () => {
  it("lista os produtos com categoria, preço e valor em estoque", async () => {
    const { requests, stockRequests } = productsApi({ "": makePage([tenis, camiseta]) });
    renderProducts();

    expect(screen.getByLabelText("Carregando produtos")).toBeInTheDocument();
    await waitFor(() => expect(rows()).toHaveLength(2));

    const tenisRow = row("Tênis Volt Runner");
    expect(await within(tenisRow).findByText("Tênis")).toBeInTheDocument();
    expect(within(tenisRow).getByText(/R\$\s*699,00/)).toBeInTheDocument();
    // 5 × 699,00
    expect(await within(tenisRow).findByText(/R\$\s*3\.495,00/)).toBeInTheDocument();
    expect(within(tenisRow).getByText("5 un. em estoque")).toBeInTheDocument();
    expect(await within(row("Camiseta Neon")).findByText("Sem estoque")).toBeInTheDocument();

    expect(Object.fromEntries(requests[0]!)).toEqual({ pageSize: "8" });
    expect(stockRequests).toEqual([`${ids.product},${ids.product2}`]);
  });

  it("estoque indisponível não derruba a lista", async () => {
    productsApi({ "": makePage([tenis]) });
    server.use(
      http.get(api("/stock"), () => HttpResponse.json({ code: "INTERNAL", message: "x" }, { status: 500 })),
    );
    renderProducts();

    expect(await screen.findByText("Estoque indisponível")).toBeInTheDocument();
    expect(within(row("Tênis Volt Runner")).getByText(/R\$\s*699,00/)).toBeInTheDocument();
  });

  it("Criar produto leva para /admin/products/new", async () => {
    productsApi({ "": makePage([tenis]) });
    const user = userEvent.setup();
    const { router } = renderProducts();

    await user.click(screen.getByRole("button", { name: "Criar produto" }));

    expect(router.state.location.pathname).toBe("/admin/products/new");
  });

  it("Editar leva para /admin/products/{id}", async () => {
    productsApi({ "": makePage([tenis, camiseta]) });
    const user = userEvent.setup();
    const { router } = renderProducts();

    await user.click(await screen.findByRole("button", { name: "Editar Camiseta Neon" }));

    expect(router.state.location.pathname).toBe(`/admin/products/${ids.product2}`);
  });

  it("busca: leva o texto para ?search= e para a API depois do debounce", async () => {
    const { requests } = productsApi({ "": makePage([tenis]) });
    const user = userEvent.setup();
    const { router } = renderProducts();
    await waitFor(() => expect(rows()).toHaveLength(1));

    await user.type(searchBox(), "neon");

    await waitFor(() => expect(router.state.location.search).toBe("?search=neon"));
    await waitFor(() => expect(requests).toHaveLength(2));
    expect(requests[1]?.get("search")).toBe("neon");
    expect(router.state.historyAction).toBe("REPLACE");
  });

  it("abrir com ?search= já preenche o campo e filtra na API", async () => {
    const { requests } = productsApi({ "": makePage([]) });
    renderProducts("/admin/products?search=bota");

    expect(searchBox()).toHaveValue("bota");
    expect(await screen.findByText("Nenhum produto encontrado para “bota”.")).toBeInTheDocument();
    expect(requests[0]?.get("search")).toBe("bota");
  });

  it("anterior/próxima navegam pelos cursores e a busca volta à página 1", async () => {
    const { requests, stockRequests } = productsApi({
      "": makePage([product(1)], "c2"),
      c2: makePage([product(2)]),
    });
    const user = userEvent.setup();
    renderProducts();
    const next = () => screen.getByRole("button", { name: "Próxima página" });

    expect(await screen.findByText("Produto 1")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Página anterior" })).toBeDisabled();

    await user.click(next());
    expect(await screen.findByText("Produto 2")).toBeInTheDocument();
    expect(screen.getByText(/Página 2/)).toBeInTheDocument();
    expect(next()).toBeDisabled();
    // O estoque acompanha os produtos da página.
    await waitFor(() => expect(stockRequests.at(-1)).toBe("00000000-0000-4000-8000-000000000002"));

    await user.type(searchBox(), "x");

    expect(await screen.findByText(/Página 1/)).toBeInTheDocument();
    await waitFor(() => expect(requests.at(-1)?.get("search")).toBe("x"));
    expect(requests.at(-1)?.has("cursor")).toBe(false);
  });

  it("sem produtos e sem busca", async () => {
    productsApi({ "": makePage([]) });
    renderProducts();

    expect(await screen.findByText("Nenhum produto cadastrado.")).toBeInTheDocument();
  });

  it("erro permite tentar de novo", async () => {
    let calls = 0;
    productsApi({});
    server.use(
      http.get(api("/products"), () => {
        calls += 1;
        return calls === 1
          ? HttpResponse.json({ code: "INTERNAL", message: "x" }, { status: 500 })
          : HttpResponse.json(makePage([tenis]));
      }),
    );
    const user = userEvent.setup();
    renderProducts();

    await user.click(await screen.findByRole("button", { name: "Tentar de novo" }));

    expect(await screen.findByText("Tênis Volt Runner")).toBeInTheDocument();
  });
});
