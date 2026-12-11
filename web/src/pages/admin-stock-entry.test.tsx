import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { describe, expect, it } from "vitest";
import type { ProductListItem } from "../requests/products";
import { ids, makePage, makeProductListItem, makeStockLevel } from "../test/fixtures";
import { renderRoutes } from "../test/render";
import { api, server } from "../test/server";
import { AdminStockEntryPage } from "./admin-stock-entry";

const tenis = makeProductListItem({
  id: ids.product,
  sku: "TENIS-VOLT-RUNNER",
  name: "Tênis Volt Runner",
  stock: { onHand: 10, reserved: 2, available: 8 },
  inStock: true,
});
const bota = makeProductListItem({
  id: ids.product2,
  sku: "BOTA-TRAIL",
  name: "Bota Trail",
  stock: { onHand: 3, reserved: 0, available: 3 },
  inStock: true,
});
const semEstoque = makeProductListItem({
  id: "00000000-0000-4000-8000-000000000999",
  sku: "BONE-NOVO",
  name: "Boné Novo",
  stock: null,
  inStock: false,
});

/** `GET /products` da busca; registra cada requisição. */
function productsApi(items: ProductListItem[] = [tenis, bota, semEstoque]) {
  const requests: URLSearchParams[] = [];
  server.use(
    http.get(api("/products"), ({ request }) => {
      const params = new URL(request.url).searchParams;
      requests.push(params);
      return HttpResponse.json(makePage(items));
    }),
  );
  return requests;
}

/** `POST /stock/restock/batch`; registra os corpos. */
function batchApi(response: () => Response = () => HttpResponse.json([makeStockLevel()])) {
  const bodies: unknown[] = [];
  server.use(
    http.post(api("/stock/restock/batch"), async ({ request }) => {
      bodies.push(await request.json());
      return response();
    }),
  );
  return bodies;
}

function renderEntry() {
  return renderRoutes(
    [
      { path: "/admin/stock", element: <p>Lista de estoque</p> },
      { path: "/admin/stock/entry", element: <AdminStockEntryPage /> },
    ],
    "/admin/stock/entry",
  );
}

const searchBox = () => screen.getByRole("combobox", { name: "Adicionar produto" });
const submitButton = () => screen.getByRole("button", { name: /^Registrar entrada/ });
const rows = () => within(screen.getByRole("table")).getAllByRole("row").slice(1, -1);

async function addProduct(user: ReturnType<typeof userEvent.setup>, query: string, name: string) {
  await user.clear(searchBox());
  await user.type(searchBox(), query);
  await user.click(await screen.findByRole("option", { name: new RegExp(name) }));
}

describe("AdminStockEntryPage", () => {
  it("busca com loadStock depois do debounce e mostra o disponível de cada produto", async () => {
    const requests = productsApi();
    const user = userEvent.setup();
    renderEntry();

    await user.type(searchBox(), "tenis");

    const options = await screen.findAllByRole("option");
    expect(requests).toHaveLength(1);
    expect(Object.fromEntries(requests[0]!)).toEqual({ search: "tenis", loadStock: "true", pageSize: "6" });
    expect(options[0]).toHaveTextContent("TENIS-VOLT-RUNNER · 8 disponíveis");
    expect(options[2]).toHaveTextContent("BONE-NOVO · sem registro de estoque");
    expect(options[2]).toHaveAttribute("aria-disabled", "true");
  });

  it("campo vazio não busca", async () => {
    const requests = productsApi();
    const user = userEvent.setup();
    renderEntry();

    await user.type(searchBox(), "   ");

    await new Promise((resolve) => setTimeout(resolve, 400));
    expect(requests).toHaveLength(0);
  });

  it("sem produto no lote, o botão fica desabilitado", () => {
    productsApi();
    renderEntry();

    expect(submitButton()).toBeDisabled();
    expect(screen.getByText(/Nenhum produto no lote/)).toBeInTheDocument();
  });

  it("adiciona produtos com o saldo e soma ao disponível; já adicionado fica marcado", async () => {
    productsApi();
    const user = userEvent.setup();
    renderEntry();

    await addProduct(user, "tenis", "Tênis Volt Runner");

    expect(rows()).toHaveLength(1);
    const cells = within(rows()[0]!).getAllByRole("cell");
    expect(cells[0]).toHaveTextContent("Tênis Volt Runner");
    expect(cells[1]).toHaveTextContent("8");
    expect(cells[3]).toHaveTextContent("+19");
    expect(submitButton()).toBeEnabled();
    expect(submitButton()).toHaveTextContent("Registrar entrada · 1 item");

    await user.click(searchBox());
    expect(await screen.findByRole("option", { name: /Tênis Volt Runner/ })).toHaveAttribute(
      "aria-disabled",
      "true",
    );
  });

  it("registra o lote só com quantidades maiores que zero e volta para a lista", async () => {
    productsApi();
    const bodies = batchApi();
    const user = userEvent.setup();
    const { router } = renderEntry();

    await addProduct(user, "tenis", "Tênis Volt Runner");
    await addProduct(user, "bota", "Bota Trail");
    const tenisQty = screen.getByRole("spinbutton", { name: "Quantidade de Tênis Volt Runner" });
    await user.clear(tenisQty);
    await user.type(tenisQty, "12");
    await user.tab();
    await user.click(within(rows()[1]!).getByRole("button", { name: "Diminuir quantidade" }));

    // Bota com 0: não vai no lote.
    expect(submitButton()).toHaveTextContent("Registrar entrada · 1 item");

    // Motivo, nota fiscal e data ficam só na tela.
    await user.type(screen.getByLabelText("Nota fiscal"), "48213");
    await user.click(submitButton());

    await waitFor(() => expect(router.state.location.pathname).toBe("/admin/stock"));
    expect(bodies).toEqual([{ items: [{ productId: ids.product, quantity: 12 }] }]);
  });

  it("todas as quantidades em zero: desabilitado", async () => {
    productsApi();
    const user = userEvent.setup();
    renderEntry();

    await addProduct(user, "tenis", "Tênis Volt Runner");
    const qty = screen.getByRole("spinbutton", { name: "Quantidade de Tênis Volt Runner" });
    await user.clear(qty);
    await user.type(qty, "0");
    await user.tab();

    expect(submitButton()).toBeDisabled();
  });

  it("remover tira a linha do lote", async () => {
    productsApi();
    const user = userEvent.setup();
    renderEntry();

    await addProduct(user, "tenis", "Tênis Volt Runner");
    await user.click(screen.getByRole("button", { name: "Remover Tênis Volt Runner do lote" }));

    expect(screen.getByText(/Nenhum produto no lote/)).toBeInTheDocument();
    expect(submitButton()).toBeDisabled();
  });

  it("falha do lote (404): mostra o erro e fica na página", async () => {
    productsApi();
    batchApi(() => HttpResponse.json({ code: "stock_not_found", message: "x" }, { status: 404 }));
    const user = userEvent.setup();
    const { router } = renderEntry();

    await addProduct(user, "tenis", "Tênis Volt Runner");
    await user.click(submitButton());

    expect(await screen.findByRole("alert")).toHaveTextContent("não tem registro de estoque");
    expect(router.state.location.pathname).toBe("/admin/stock/entry");
    expect(rows()).toHaveLength(1);
  });
});
