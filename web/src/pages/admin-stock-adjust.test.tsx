import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { describe, expect, it } from "vitest";
import type { StockMovement } from "../requests/stock";
import { ids, makeCatalogProduct, makeCategory, makePage, makeStockLevel } from "../test/fixtures";
import { renderRoutes } from "../test/render";
import { api, server } from "../test/server";
import { AdminStockAdjustPage } from "./admin-stock-adjust";

const ORDER_ID = "0193a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b";

const movement = (override: Partial<StockMovement>): StockMovement => ({
  id: 1,
  type: "ADJUST",
  quantity: 5,
  orderId: null,
  occurredAt: "2026-12-06T12:42:00.000Z",
  ...override,
});

/** Produto, saldo, categorias e extrato; registra as escritas. */
function setup({
  stock = makeStockLevel({ onHand: 10, reserved: 2, available: 8 }),
  movements = [] as StockMovement[],
} = {}) {
  const writes: { path: string; body: unknown }[] = [];
  const movementQueries: URLSearchParams[] = [];
  server.use(
    http.get(api("/products/:id"), () => HttpResponse.json(makeCatalogProduct())),
    http.get(api("/categories"), () => HttpResponse.json([makeCategory({ name: "Tênis" })])),
    http.get(api("/stock/:productId"), () => HttpResponse.json(stock)),
    http.get(api("/stock/:productId/movements"), ({ request }) => {
      movementQueries.push(new URL(request.url).searchParams);
      return HttpResponse.json(makePage(movements));
    }),
  );
  return { writes, movementQueries };
}

function renderAdjust(path = `/admin/stock/${ids.product}`) {
  return renderRoutes(
    [
      { path: "/admin/stock", element: <p>Lista de estoque</p> },
      { path: "/admin/stock/:id", element: <AdminStockAdjustPage /> },
    ],
    path,
  );
}

const quantityInput = () => screen.getByRole("spinbutton", { name: "Quantidade" });
const saveButton = () => screen.getByRole("button", { name: "Salvar ajuste" });
const summary = () => screen.getByRole("region", { name: "Situação atual" });

async function loaded() {
  await screen.findByRole("heading", { name: "Ajustar estoque" });
}

describe("AdminStockAdjustPage", () => {
  it("carrega produto e saldo pelo id da rota", async () => {
    setup();
    renderAdjust();

    expect(screen.getByLabelText("Carregando estoque do produto")).toBeInTheDocument();
    await loaded();

    expect(within(summary()).getByText("Tênis Volt Runner")).toBeInTheDocument();
    expect(await within(summary()).findByText("TENIS-VOLT-RUNNER · Tênis")).toBeInTheDocument();
    const stat = (label: string) => within(summary()).getByText(label).nextElementSibling;
    expect(stat("Disponível")).toHaveTextContent("8");
    expect(stat("Reservado")).toHaveTextContent("2");
    expect(stat("Físico")).toHaveTextContent("10");
    expect(stat("A caminho")).toHaveTextContent("—");
    expect(stat("Mínimo")).toHaveTextContent("—");
  });

  it("entrada: POST restock com a quantidade e volta para a lista", async () => {
    const { writes } = setup();
    server.use(
      http.post(api("/stock/:productId/restock"), async ({ request }) => {
        writes.push({ path: new URL(request.url).pathname, body: await request.json() });
        return HttpResponse.json(makeStockLevel({ onHand: 13, available: 11 }));
      }),
    );
    const user = userEvent.setup();
    const { router } = renderAdjust();
    await loaded();

    await user.clear(quantityInput());
    await user.type(quantityInput(), "3");
    await user.tab();
    await user.click(saveButton());

    await waitFor(() => expect(router.state.location.pathname).toBe("/admin/stock"));
    expect(writes).toEqual([{ path: `/stock/${ids.product}/restock`, body: { quantity: 3 } }]);
  });

  it("saída: POST write-off, com o resultado previsto e limitada ao disponível", async () => {
    const { writes } = setup();
    server.use(
      http.post(api("/stock/:productId/write-off"), async ({ request }) => {
        writes.push({ path: new URL(request.url).pathname, body: await request.json() });
        return HttpResponse.json(makeStockLevel({ onHand: 8, available: 6 }));
      }),
    );
    const user = userEvent.setup();
    const { router } = renderAdjust();
    await loaded();

    await user.click(screen.getByRole("radio", { name: "Saída" }));
    expect(quantityInput()).toHaveValue(1);

    await user.clear(quantityInput());
    await user.type(quantityInput(), "50");
    await user.tab();
    expect(quantityInput()).toHaveValue(8);

    await user.click(screen.getByRole("button", { name: "Diminuir quantidade" }));
    const result = screen.getByRole("region", { name: "Resultado do ajuste" });
    expect(result).toHaveTextContent("Disponívelde8para1");
    expect(result).toHaveTextContent("Físicode10para3");

    await user.click(saveButton());

    await waitFor(() => expect(router.state.location.pathname).toBe("/admin/stock"));
    expect(writes).toEqual([{ path: `/stock/${ids.product}/write-off`, body: { quantity: 7 } }]);
  });

  it("saída sem disponível: não deixa salvar", async () => {
    setup({ stock: makeStockLevel({ onHand: 2, reserved: 2, available: 0 }) });
    const user = userEvent.setup();
    renderAdjust();
    await loaded();

    await user.click(screen.getByRole("radio", { name: "Saída" }));

    expect(screen.getByText("Sem unidades disponíveis para saída.")).toBeInTheDocument();
    expect(saveButton()).toBeDisabled();
  });

  it("estoque insuficiente (409): mostra o erro e fica na página", async () => {
    setup();
    server.use(
      http.post(api("/stock/:productId/write-off"), () =>
        HttpResponse.json({ code: "insufficient_stock", message: "x" }, { status: 409 }),
      ),
    );
    const user = userEvent.setup();
    const { router } = renderAdjust();
    await loaded();

    await user.click(screen.getByRole("radio", { name: "Saída" }));
    await user.click(saveButton());

    expect(await screen.findByRole("alert")).toHaveTextContent("A quantidade passou do disponível");
    expect(router.state.location.pathname).toBe(`/admin/stock/${ids.product}`);
  });

  it("Motivo, Observação e Mínimo ficam na tela, mas não vão para a API", async () => {
    const { writes } = setup();
    server.use(
      http.post(api("/stock/:productId/restock"), async ({ request }) => {
        writes.push({ path: new URL(request.url).pathname, body: await request.json() });
        return HttpResponse.json(makeStockLevel());
      }),
    );
    const user = userEvent.setup();
    const { router } = renderAdjust();
    await loaded();

    await user.type(screen.getByLabelText(/Observação/), "NF 123");
    await user.type(screen.getByLabelText("Estoque mínimo"), "15");
    expect(screen.getByText("Volta a ficar acima do mínimo", { exact: false })).toBeInTheDocument();
    await user.click(saveButton());

    await waitFor(() => expect(router.state.location.pathname).toBe("/admin/stock"));
    expect(writes[0]?.body).toEqual({ quantity: 10 });
  });

  it("últimas movimentações vêm do extrato (5 mais recentes)", async () => {
    const { movementQueries } = setup({
      movements: [
        movement({ id: 4, type: "COMMIT", quantity: 1, orderId: ORDER_ID }),
        movement({ id: 3, type: "RESERVE", quantity: 2, orderId: ORDER_ID }),
        movement({ id: 2, type: "ADJUST", quantity: -3 }),
        movement({ id: 1, type: "ADJUST", quantity: 20 }),
      ],
    });
    renderAdjust();
    await loaded();

    const history = screen.getByRole("region", { name: "Últimas movimentações" });
    await waitFor(() => expect(within(history).getAllByRole("listitem")).toHaveLength(4));
    const lines = within(history).getAllByRole("listitem").map((item) => item.textContent);
    expect(lines[0]).toMatch(/^Venda · Pedido #2E3F4A5B.*−1$/);
    expect(lines[1]).toMatch(/^Reserva · Pedido #2E3F4A5B.*−2$/);
    expect(lines[2]).toMatch(/^Saída manual.*−3$/);
    expect(lines[3]).toMatch(/^Entrada manual.*\+20$/);
    expect(movementQueries[0]?.get("pageSize")).toBe("5");
  });

  it("sem movimentações", async () => {
    setup();
    renderAdjust();

    expect(await screen.findByText("Nenhuma movimentação registrada.")).toBeInTheDocument();
  });

  it("produto sem estoque (404): não encontrado", async () => {
    setup();
    server.use(
      http.get(api("/stock/:productId"), () =>
        HttpResponse.json({ code: "stock_not_found", message: "x" }, { status: 404 }),
      ),
    );
    renderAdjust();

    expect(await screen.findByRole("heading", { name: "Produto não encontrado" })).toBeInTheDocument();
  });

  it("falha ao carregar: tentar de novo", async () => {
    setup();
    let calls = 0;
    server.use(
      http.get(api("/stock/:productId"), () => {
        calls += 1;
        return calls === 1
          ? HttpResponse.json({ code: "internal", message: "x" }, { status: 500 })
          : HttpResponse.json(makeStockLevel());
      }),
    );
    const user = userEvent.setup();
    renderAdjust();

    await user.click(await screen.findByRole("button", { name: "Tentar de novo" }));

    await loaded();
  });

  it("Cancelar volta para a lista sem escrever", async () => {
    setup();
    const user = userEvent.setup();
    const { router } = renderAdjust();
    await loaded();

    await user.click(screen.getByRole("button", { name: "Cancelar" }));

    expect(router.state.location.pathname).toBe("/admin/stock");
  });
});
