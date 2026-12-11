import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { OrderHistory, OrderStatus } from "../requests/orders";
import { ids, makeOrderListItem, makePage } from "../test/fixtures";
import { storeSession } from "../test/handlers";
import { renderRoutes } from "../test/render";
import { api, server } from "../test/server";
import { OrdersPage } from "./orders";

const orderB = "00000000-0000-4000-8000-0000302";

function renderOrders() {
  return renderRoutes(
    [
      { path: "/orders", element: <OrdersPage /> },
      { path: "/catalog", element: <p>Catálogo</p> },
    ],
    "/orders",
  );
}

/** Card do pedido pelo número curto (8 últimos caracteres do id). */
const card = (number: string) =>
  screen.getByRole("heading", { name: `Pedido #${number}` }).closest("li") as HTMLElement;

function historyHandler(history: Record<string, OrderHistory>) {
  const requested: string[] = [];
  server.use(
    http.get(api("/orders/me/:id/history"), ({ params }) => {
      requested.push(String(params.id));
      return HttpResponse.json(history[String(params.id)] ?? []);
    }),
  );
  return requested;
}

describe("OrdersPage", () => {
  it("deslogado: pede login e não busca pedidos", async () => {
    // Sem handler de /orders/me: se buscasse, o teste falharia.
    server.use(storeSession.loggedOut());
    renderOrders();

    expect(await screen.findByText("Entre para ver seus pedidos.")).toBeInTheDocument();
  });

  it("lista os pedidos do usuário logado com total, status e cartão", async () => {
    let auth: string | null = null;
    server.use(
      storeSession.loggedIn(),
      http.get(api("/orders/me"), ({ request }) => {
        auth = request.headers.get("Authorization");
        return HttpResponse.json(
          makePage([
            makeOrderListItem({ status: "DELIVERED" }),
            makeOrderListItem({ id: orderB, number: 302, status: "DELIVERY_FAILED", totalCents: 12900, cardLast4: "0003" }),
          ]),
        );
      }),
    );
    historyHandler({});
    renderOrders();

    expect(screen.getByLabelText("Carregando pedidos")).toBeInTheDocument();
    await screen.findByRole("heading", { name: "Pedido #301" });
    expect(auth).toBe("Bearer token-1");

    const first = card("301");
    const second = card("302");
    expect(within(first).getByText("Entregue")).toBeInTheDocument();
    // O total fica ao lado do rótulo "Total" (o card aberto repete o preço nos itens).
    expect(within(first).getByText("Total").nextElementSibling).toHaveTextContent(/R\$\s*699,00/);
    expect(within(second).getByText("Total").nextElementSibling).toHaveTextContent(/R\$\s*129,00/);
    expect(within(second).getByText("Entrega falhou")).toBeInTheDocument();
    expect(within(second).getByText(/Cartão final 0003/)).toBeInTheDocument();
  });

  it("o primeiro pedido abre com itens e o acompanhamento do histórico", async () => {
    server.use(
      storeSession.loggedIn(),
      http.get(api("/orders/me"), () =>
        HttpResponse.json(
          makePage([
            makeOrderListItem({ status: "PAYMENT_FAILED", failureReason: "Cartão recusado" }),
            makeOrderListItem({ id: orderB, number: 302 }),
          ]),
        ),
      ),
    );
    const requested = historyHandler({
      [ids.order]: [
        { status: "PENDING", reason: null, occurredAt: "2026-01-01T10:00:00.000Z" },
        { status: "PAYMENT_FAILED", reason: "Sem saldo", occurredAt: "2026-01-01T10:01:00.000Z" },
      ],
    });
    renderOrders();

    expect(await screen.findByText("Tênis Volt Runner")).toBeInTheDocument();
    expect(screen.getByText("Cartão recusado")).toBeInTheDocument();
    expect(await screen.findByText("Pagamento recusado")).toBeInTheDocument();
    expect(screen.getByText("Aguardando pagamento")).toBeInTheDocument();
    expect(screen.getByText("Sem saldo")).toBeInTheDocument();
    // O passo atual é o último do histórico.
    expect(screen.getByText("Pagamento recusado").closest("li")).toHaveAttribute("aria-current", "step");
    // Só o card aberto busca o histórico.
    expect(requested).toEqual([ids.order]);
  });

  it("expandir outro pedido busca o histórico dele", async () => {
    server.use(
      storeSession.loggedIn(),
      http.get(api("/orders/me"), () =>
        HttpResponse.json(makePage([makeOrderListItem(), makeOrderListItem({ id: orderB, number: 302, status: "REFUNDED" })])),
      ),
    );
    const requested = historyHandler({
      [orderB]: [
        { status: "PENDING", reason: null, occurredAt: "2026-01-01T10:00:00.000Z" },
        { status: "REFUNDED", reason: null, occurredAt: "2026-01-02T10:00:00.000Z" },
      ],
    });
    const user = userEvent.setup();
    renderOrders();

    await user.click(await screen.findByRole("button", { name: "Ver detalhes do pedido #302" }));

    expect(await screen.findByText("Pagamento estornado")).toBeInTheDocument();
    expect(within(card("302")).getByText("Estornado")).toBeInTheDocument();
    await waitFor(() => expect(requested).toEqual([ids.order, orderB]));
  });

  it("falha no histórico permite tentar de novo", async () => {
    let calls = 0;
    server.use(
      storeSession.loggedIn(),
      http.get(api("/orders/me"), () => HttpResponse.json(makePage([makeOrderListItem()]))),
      http.get(api("/orders/me/:id/history"), () => {
        calls += 1;
        return calls === 1
          ? HttpResponse.json({ code: "INTERNAL", message: "x" }, { status: 500 })
          : HttpResponse.json([{ status: "PENDING", reason: null, occurredAt: "2026-01-01T10:00:00.000Z" }]);
      }),
    );
    const user = userEvent.setup();
    renderOrders();

    await user.click(await screen.findByRole("button", { name: "Tentar de novo" }));

    expect(await screen.findByText("Aguardando pagamento")).toBeInTheDocument();
  });

  it("sem pedidos: convida a ver produtos", async () => {
    server.use(storeSession.loggedIn(), http.get(api("/orders/me"), () => HttpResponse.json(makePage([]))));
    const user = userEvent.setup();
    const { router } = renderOrders();

    await user.click(await screen.findByRole("button", { name: "Ver produtos" }));

    expect(router.state.location.pathname).toBe("/catalog");
  });

  it("carrega mais pelo cursor", async () => {
    const cursors: (string | null)[] = [];
    server.use(
      storeSession.loggedIn(),
      http.get(api("/orders/me"), ({ request }) => {
        const params = new URL(request.url).searchParams;
        cursors.push(params.get("cursor"));
        return HttpResponse.json(
          params.get("cursor")
            ? makePage([makeOrderListItem({ id: "00000000-0000-4000-8000-0000abcdef12", number: 999 })])
            : makePage([makeOrderListItem()], "c2"),
        );
      }),
    );
    historyHandler({});
    const user = userEvent.setup();
    renderOrders();

    await user.click(await screen.findByRole("button", { name: "Carregar mais" }));

    expect(await screen.findByRole("heading", { name: "Pedido #999" })).toBeInTheDocument();
    expect(cursors).toEqual([null, "c2"]);
    expect(screen.queryByRole("button", { name: "Carregar mais" })).not.toBeInTheDocument();
  });

  it("erro ao listar permite tentar de novo", async () => {
    let calls = 0;
    server.use(
      storeSession.loggedIn(),
      http.get(api("/orders/me"), () => {
        calls += 1;
        return calls === 1
          ? HttpResponse.json({ code: "INTERNAL", message: "x" }, { status: 500 })
          : HttpResponse.json(makePage([makeOrderListItem()]));
      }),
    );
    historyHandler({});
    const user = userEvent.setup();
    renderOrders();

    await user.click(await screen.findByRole("button", { name: "Tentar de novo" }));

    expect(await screen.findByRole("heading", { name: "Pedido #301" })).toBeInTheDocument();
  });
});

describe("OrdersPage: acompanhamento automático", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  const minute = () => act(() => vi.advanceTimersByTimeAsync(60_000));

  /** API cujo status do pedido segue `statuses`, um por busca da lista (o último repete). */
  function statusSequence(...statuses: OrderStatus[]) {
    let listCalls = 0;
    let historyCalls = 0;
    const current = () => statuses[Math.min(listCalls, statuses.length) - 1];
    server.use(
      storeSession.loggedIn(),
      http.get(api("/orders/me"), () => {
        listCalls += 1;
        return HttpResponse.json(makePage([makeOrderListItem({ status: current() })]));
      }),
      http.get(api("/orders/me/:id/history"), () => {
        historyCalls += 1;
        const upTo = statuses.slice(0, statuses.indexOf(current()) + 1);
        return HttpResponse.json(
          upTo.map((status, index) => ({
            status,
            reason: null,
            occurredAt: `2026-01-0${index + 1}T10:00:00.000Z`,
          })),
        );
      }),
    );
    return { listCalls: () => listCalls, historyCalls: () => historyCalls };
  }

  it("atualiza a cada minuto enquanto PENDING ou SHIPPED e para no status final", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const calls = statusSequence("PENDING", "SHIPPED", "DELIVERED");
    renderOrders();
    await screen.findByRole("heading", { name: "Pedido #301" });
    const tag = async (label: string) =>
      expect(await within(card("301")).findByText(label)).toBeInTheDocument();

    await tag("Pendente");
    expect(await screen.findByText("Aguardando pagamento")).toBeInTheDocument();
    expect(calls.listCalls()).toBe(1);

    await minute();
    await tag("Enviado");
    // O card aberto busca o acompanhamento de novo quando o status muda.
    expect(await screen.findByText("Produto enviado")).toBeInTheDocument();

    await minute();
    await tag("Entregue");
    expect(await screen.findByText("Pedido entregue")).toBeInTheDocument();
    expect(calls.listCalls()).toBe(3);
    expect(calls.historyCalls()).toBe(3);

    // DELIVERED é final: não busca mais.
    await minute();
    await minute();
    expect(calls.listCalls()).toBe(3);
  });

  it.each<OrderStatus>(["PAID", "DELIVERED", "PAYMENT_FAILED", "DELIVERY_FAILED", "REFUNDED"])(
    "%s não é acompanhado",
    async (status) => {
      vi.useFakeTimers({ shouldAdvanceTime: true });
      const calls = statusSequence(status);
      renderOrders();
      await screen.findByRole("heading", { name: "Pedido #301" });

      await minute();
      await minute();

      expect(calls.listCalls()).toBe(1);
    },
  );

  it("um pedido acompanhado no meio de finais mantém a lista inteira atualizando", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    let calls = 0;
    server.use(
      storeSession.loggedIn(),
      http.get(api("/orders/me"), () => {
        calls += 1;
        return HttpResponse.json(
          makePage([makeOrderListItem({ status: "DELIVERED" }), makeOrderListItem({ id: orderB, number: 302, status: "SHIPPED" })]),
        );
      }),
    );
    historyHandler({});
    renderOrders();
    await screen.findByRole("heading", { name: "Pedido #302" });

    await minute();

    await waitFor(() => expect(calls).toBe(2));
  });
});
