import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { describe, expect, it } from "vitest";
import type { OrderStatus } from "../requests/orders";
import { setAccessToken } from "../shared/api";
import { makeOrder, makeOrderListItem, makePage } from "../test/fixtures";
import { renderRoutes } from "../test/render";
import { api, server } from "../test/server";
import { AdminOrdersPage } from "./admin-orders";

/** Pedido de número `n` (o `number` da API, mostrado como `#n`). */
const order = (n: number, status: OrderStatus = "PENDING", totalCents = 69900) =>
  makeOrderListItem({
    id: `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`,
    number: n,
    status,
    totalCents,
  });

/** API do painel que registra cada requisição; `pages` por cursor ("" = primeira). */
function ordersApi(pages: Record<string, ReturnType<typeof makePage>>) {
  const requests: URLSearchParams[] = [];
  server.use(
    http.get(api("/orders"), ({ request }) => {
      const params = new URL(request.url).searchParams;
      requests.push(params);
      return HttpResponse.json(pages[params.get("cursor") ?? ""] ?? makePage([]));
    }),
  );
  return requests;
}

function renderOrders(path = "/admin/orders") {
  return renderRoutes([{ path: "/admin/orders", element: <AdminOrdersPage /> }], path);
}

const rows = () => within(screen.getByRole("table")).getAllByRole("row").slice(1);
const row = (number: string) =>
  screen.getByRole("cell", { name: `#${number}` }).closest("tr") as HTMLElement;
const shipButton = (number: string) =>
  screen.getByRole("button", { name: `Despachar pedido #${number}` });
const searchBox = () => screen.getByRole("searchbox", { name: "Buscar pedido ou cliente" });

describe("AdminOrdersPage", () => {
  it("lista os pedidos da API com número, data, total e status", async () => {
    const requests = ordersApi({
      "": makePage([order(1, "PAID"), order(2, "DELIVERY_FAILED", 12900)]),
    });
    renderOrders();

    expect(screen.getByLabelText("Carregando pedidos")).toBeInTheDocument();
    await waitFor(() => expect(rows()).toHaveLength(2));

    const paid = row("1");
    expect(within(paid).getByText("Pago")).toBeInTheDocument();
    expect(within(paid).getByText(/R\$\s*699,00/)).toBeInTheDocument();
    expect(within(paid).getByText("01/01/2026")).toBeInTheDocument();
    // O cliente vem no próprio item (LEFT JOIN da API).
    expect(within(paid).getAllByRole("cell")[1]).toHaveTextContent("Maria");
    expect(within(row("2")).getByText("Entrega falhou")).toBeInTheDocument();
    expect(Object.fromEntries(requests[0]!)).toEqual({ pageSize: "10" });
  });

  it("Despachar só fica habilitado para pedidos pagos", async () => {
    ordersApi({ "": makePage([order(1, "PAID"), order(2, "PENDING"), order(3, "SHIPPED")]) });
    renderOrders();
    await waitFor(() => expect(rows()).toHaveLength(3));

    expect(shipButton("1")).toBeEnabled();
    expect(shipButton("2")).toBeDisabled();
    expect(shipButton("3")).toBeDisabled();
  });

  it("Despachar chama POST /orders/:id/ship e a lista volta com o pedido Enviado", async () => {
    let shipped = false;
    let auth: string | null = null;
    server.use(
      http.get(api("/orders"), () =>
        HttpResponse.json(makePage([order(1, shipped ? "SHIPPED" : "PAID")])),
      ),
      http.post(api("/orders/:id/ship"), ({ params, request }) => {
        expect(params.id).toBe(order(1).id);
        auth = request.headers.get("Authorization");
        shipped = true;
        return HttpResponse.json(makeOrder({ id: order(1).id, status: "SHIPPED" }));
      }),
    );
    setAccessToken("admin", "token-admin");
    const user = userEvent.setup();
    renderOrders();
    await waitFor(() => expect(rows()).toHaveLength(1));

    await user.click(shipButton("1"));

    expect(await within(row("1")).findByText("Enviado")).toBeInTheDocument();
    expect(auth).toBe("Bearer token-admin");
    expect(shipButton("1")).toBeDisabled();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("pedido que não está mais pago (409): alerta com o número e a lista recarrega", async () => {
    let listed = 0;
    server.use(
      http.get(api("/orders"), () => {
        listed += 1;
        return HttpResponse.json(makePage([order(1, listed === 1 ? "PAID" : "PAYMENT_FAILED")]));
      }),
      http.post(api("/orders/:id/ship"), () =>
        HttpResponse.json(
          { code: "invalid_order_transition", message: "Transição de pedido inválida: PAYMENT_FAILED -> SHIPPED" },
          { status: 409 },
        ),
      ),
    );
    const user = userEvent.setup();
    renderOrders();
    await waitFor(() => expect(rows()).toHaveLength(1));

    await user.click(shipButton("1"));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Não foi possível despachar o pedido #1: ele não está mais Pago.",
    );
    await waitFor(() => expect(shipButton("1")).toBeDisabled());
    expect(listed).toBe(2);
  });

  it("busca: leva o texto para ?search= e para a API depois do debounce, com o # (a API aceita)", async () => {
    const requests = ordersApi({ "": makePage([order(1)]) });
    const user = userEvent.setup();
    const { router } = renderOrders();
    await waitFor(() => expect(rows()).toHaveLength(1));

    await user.type(searchBox(), "#abc");

    await waitFor(() => expect(router.state.location.search).toBe("?search=%23abc"));
    await waitFor(() => expect(requests).toHaveLength(2));
    expect(requests[1]?.get("search")).toBe("#abc");
    expect(router.state.historyAction).toBe("REPLACE");
  });

  it("abrir com ?search= já preenche o campo e filtra na API", async () => {
    const requests = ordersApi({ "": makePage([]) });
    renderOrders("/admin/orders?search=ana");

    expect(searchBox()).toHaveValue("ana");
    expect(await screen.findByText("Nenhum pedido encontrado para “ana”.")).toBeInTheDocument();
    expect(requests[0]?.get("search")).toBe("ana");
  });

  it("anterior/próxima navegam pelos cursores e a busca volta à página 1", async () => {
    const requests = ordersApi({
      "": makePage([order(1)], "c2"),
      c2: makePage([order(2)]),
    });
    const user = userEvent.setup();
    renderOrders();
    const next = () => screen.getByRole("button", { name: "Próxima página" });

    await waitFor(() => expect(rows()).toHaveLength(1));
    expect(screen.getByRole("button", { name: "Página anterior" })).toBeDisabled();

    await user.click(next());
    expect(await screen.findByRole("cell", { name: "#2" })).toBeInTheDocument();
    expect(screen.getByText(/Página 2/)).toBeInTheDocument();
    expect(next()).toBeDisabled();

    await user.type(searchBox(), "x");

    expect(await screen.findByText(/Página 1/)).toBeInTheDocument();
    await waitFor(() => expect(requests.at(-1)?.get("search")).toBe("x"));
    expect(requests.at(-1)?.has("cursor")).toBe(false);
  });

  it("pedido sem cliente (LEFT JOIN sem par): —", async () => {
    ordersApi({ "": makePage([{ ...order(1), user: null }]) });
    renderOrders();
    await waitFor(() => expect(rows()).toHaveLength(1));

    expect(within(row("1")).getAllByRole("cell")[1]).toHaveTextContent("—");
  });

  it("sem pedidos e sem busca", async () => {
    ordersApi({ "": makePage([]) });
    renderOrders();

    expect(await screen.findByText("Nenhum pedido ainda.")).toBeInTheDocument();
  });

  it("erro permite tentar de novo", async () => {
    let calls = 0;
    server.use(
      http.get(api("/orders"), () => {
        calls += 1;
        return calls === 1
          ? HttpResponse.json({ code: "INTERNAL", message: "x" }, { status: 500 })
          : HttpResponse.json(makePage([order(1)]));
      }),
    );
    const user = userEvent.setup();
    renderOrders();

    await user.click(await screen.findByRole("button", { name: "Tentar de novo" }));

    expect(await screen.findByRole("cell", { name: "#1" })).toBeInTheDocument();
  });
});
