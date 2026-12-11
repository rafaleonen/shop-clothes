import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { describe, expect, it } from "vitest";
import type { StockOverviewItem } from "../requests/stock";
import { ids, makePage, makeStockLevel } from "../test/fixtures";
import { renderRoutes } from "../test/render";
import { api, server } from "../test/server";
import { AdminStockPage } from "./admin-stock";

type ItemOverride = Partial<Omit<StockOverviewItem, "product">> & { sku?: string; productName?: string };

/** Uma linha de `GET /stock/overview`: o saldo e o `product` (sku e nome sobrescrevíveis). */
const item = (n: number, { sku, productName, ...level }: ItemOverride = {}): StockOverviewItem => {
  const productId = level.productId ?? `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
  return {
    ...makeStockLevel({ productId }),
    ...level,
    product: {
      id: productId,
      sku: sku ?? `SKU-${n}`,
      name: productName ?? `Produto ${n}`,
      priceCents: 9990,
      imageUrl: null,
      active: true,
    },
  };
};

/** `GET /stock/overview`; registra cada requisição. `pages` por cursor ("" = primeira). */
function stockApi(pages: Record<string, ReturnType<typeof makePage>>) {
  const requests: URLSearchParams[] = [];
  server.use(
    http.get(api("/stock/overview"), ({ request }) => {
      const params = new URL(request.url).searchParams;
      requests.push(params);
      return HttpResponse.json(pages[params.get("cursor") ?? ""] ?? makePage([]));
    }),
  );
  return requests;
}

function renderStock(path = "/admin/stock") {
  return renderRoutes(
    [
      { path: "/admin/stock", element: <AdminStockPage /> },
      { path: "/admin/stock/entry", element: <p>Entrada em lote</p> },
      { path: "/admin/stock/:id", element: <p>Ajuste</p> },
    ],
    path,
  );
}

const rows = () => within(screen.getByRole("table")).getAllByRole("row").slice(1);
const searchBox = () => screen.getByRole("searchbox", { name: "Buscar SKU ou produto" });

describe("AdminStockPage", () => {
  it("lista os saldos da API; A caminho e Estoque mínimo ficam com —", async () => {
    const requests = stockApi({
      "": makePage([
        item(1, { productId: ids.product, sku: "TENIS-VOLT-RUNNER", productName: "Tênis Volt Runner", onHand: 10, reserved: 2, available: 8 }),
      ]),
    });
    renderStock();

    expect(screen.getByLabelText("Carregando estoque")).toBeInTheDocument();
    await waitFor(() => expect(rows()).toHaveLength(1));

    const cells = within(rows()[0]!).getAllByRole("cell");
    expect(cells[0]).toHaveTextContent("TENIS-VOLT-RUNNER");
    expect(cells[0]).toHaveTextContent("Tênis Volt Runner");
    expect(cells.slice(1, 6).map((cell) => cell.textContent)).toEqual(["8", "2", "10", "—", "—"]);
    expect(Object.fromEntries(requests[0]!)).toEqual({ pageSize: "8" });
  });

  it("saldo sem produto (LEFT JOIN sem par): SKU e nome com —, Ajustar continua", async () => {
    stockApi({ "": makePage([{ ...item(1, { productId: ids.product }), product: null }]) });
    renderStock();
    await waitFor(() => expect(rows()).toHaveLength(1));

    const cells = within(rows()[0]!).getAllByRole("cell");
    expect(cells[0]).toHaveTextContent("——");
    expect(cells.slice(1, 4).map((cell) => cell.textContent)).toEqual(["8", "2", "10"]);
    expect(screen.getByRole("button", { name: `Ajustar quantidade de ${ids.product}` })).toBeInTheDocument();
  });

  it("cada linha só tem Ajustar, que leva para /admin/stock/{id}", async () => {
    stockApi({ "": makePage([item(1, { productId: ids.product, sku: "TENIS-VOLT-RUNNER" })]) });
    const user = userEvent.setup();
    const { router } = renderStock();
    await waitFor(() => expect(rows()).toHaveLength(1));

    expect(within(rows()[0]!).getAllByRole("button")).toHaveLength(1);
    expect(screen.queryByRole("button", { name: /Registrar entrada de/ })).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Ajustar quantidade de TENIS-VOLT-RUNNER" }));

    expect(router.state.location.pathname).toBe(`/admin/stock/${ids.product}`);
  });

  it("Registrar entrada, no topo, leva para a entrada em lote", async () => {
    stockApi({ "": makePage([item(1)]) });
    const user = userEvent.setup();
    const { router } = renderStock();

    await user.click(screen.getByRole("button", { name: "Registrar entrada" }));

    expect(router.state.location.pathname).toBe("/admin/stock/entry");
  });

  it("busca: leva o texto para ?search= e para a API depois do debounce", async () => {
    const requests = stockApi({ "": makePage([item(1)]) });
    const user = userEvent.setup();
    const { router } = renderStock();
    await waitFor(() => expect(rows()).toHaveLength(1));

    await user.type(searchBox(), "tenis");

    await waitFor(() => expect(router.state.location.search).toBe("?search=tenis"));
    await waitFor(() => expect(requests).toHaveLength(2));
    expect(requests[1]?.get("search")).toBe("tenis");
    expect(requests[1]?.has("productIds")).toBe(false);
    expect(router.state.historyAction).toBe("REPLACE");
  });

  it("abrir com ?search= já preenche o campo e filtra na API", async () => {
    const requests = stockApi({ "": makePage([]) });
    renderStock("/admin/stock?search=bota");

    expect(searchBox()).toHaveValue("bota");
    expect(await screen.findByText("Nenhum SKU encontrado para “bota”.")).toBeInTheDocument();
    expect(requests[0]?.get("search")).toBe("bota");
  });

  it("anterior/próxima navegam pelos cursores e a busca volta à página 1", async () => {
    const requests = stockApi({
      "": makePage([item(1)], "c2"),
      c2: makePage([item(2)]),
    });
    const user = userEvent.setup();
    renderStock();
    const next = () => screen.getByRole("button", { name: "Próxima página" });

    expect(await screen.findByText("SKU-1")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Página anterior" })).toBeDisabled();

    await user.click(next());
    expect(await screen.findByText("SKU-2")).toBeInTheDocument();
    expect(screen.getByText(/Página 2/)).toBeInTheDocument();
    expect(next()).toBeDisabled();

    await user.type(searchBox(), "x");

    expect(await screen.findByText(/Página 1/)).toBeInTheDocument();
    await waitFor(() => expect(requests.at(-1)?.get("search")).toBe("x"));
    expect(requests.at(-1)?.has("cursor")).toBe(false);
  });

  it("sem estoque e sem busca", async () => {
    stockApi({ "": makePage([]) });
    renderStock();

    expect(await screen.findByText("Nenhum produto com estoque.")).toBeInTheDocument();
  });

  it("erro permite tentar de novo", async () => {
    let calls = 0;
    server.use(
      http.get(api("/stock/overview"), () => {
        calls += 1;
        return calls === 1
          ? HttpResponse.json({ code: "INTERNAL", message: "x" }, { status: 500 })
          : HttpResponse.json(makePage([item(1)]));
      }),
    );
    const user = userEvent.setup();
    renderStock();

    expect(await screen.findByText("Não foi possível carregar o estoque.")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Tentar de novo" }));

    expect(await screen.findByText("SKU-1")).toBeInTheDocument();
  });
});
