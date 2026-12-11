import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { describe, expect, it } from "vitest";
import type { Cart } from "../requests/cart";
import { ids, makeCatalogProduct, makeCategory, makeOrder } from "../test/fixtures";
import { storeSession } from "../test/handlers";
import { renderRoutes } from "../test/render";
import { api, server } from "../test/server";
import { CartPage } from "./cart";

const tenis = makeCatalogProduct();
const camiseta = makeCatalogProduct({
  id: ids.product2,
  name: "Camiseta Neon",
  sku: "CAMISETA-NEON",
  priceCents: 12900,
  categoryId: ids.category2,
});

function cartOf(...lines: [string, number][]): Cart {
  return {
    items: lines.map(([productId, quantity]) => ({ productId, quantity })),
    totalQuantity: lines.reduce((sum, [, quantity]) => sum + quantity, 0),
  };
}

/**
 * Sessão logada, catálogo e um carrinho com estado, como a API: PATCH e DELETE alteram
 * e devolvem o carrinho inteiro. Devolve o log das requisições de escrita.
 */
function setup(initial: Cart = cartOf([ids.product, 1], [ids.product2, 2])) {
  let cart = initial;
  const writes: string[] = [];
  const save = (items: Cart["items"]) => {
    cart = { items, totalQuantity: items.reduce((sum, item) => sum + item.quantity, 0) };
    return HttpResponse.json(cart);
  };
  server.use(
    storeSession.loggedIn(),
    http.get(api("/cart"), () => HttpResponse.json(cart)),
    http.get(api("/products/:id"), ({ params }) =>
      params.id === ids.product
        ? HttpResponse.json(tenis)
        : params.id === ids.product2
          ? HttpResponse.json(camiseta)
          : HttpResponse.json({ code: "NOT_FOUND", message: "x" }, { status: 404 }),
    ),
    http.get(api("/categories"), () =>
      HttpResponse.json([makeCategory(), makeCategory({ id: ids.category2, name: "Camisetas", slug: "camisetas" })]),
    ),
    http.patch(api("/cart/items/:productId"), async ({ params, request }) => {
      const { quantity } = (await request.json()) as { quantity: number };
      writes.push(`PATCH ${String(params.productId)} ${quantity}`);
      return save(cart.items.map((item) => (item.productId === params.productId ? { ...item, quantity } : item)));
    }),
    http.delete(api("/cart/items/:productId"), ({ params }) => {
      writes.push(`DELETE ${String(params.productId)}`);
      return save(cart.items.filter((item) => item.productId !== params.productId));
    }),
  );
  return writes;
}

function renderCart() {
  return renderRoutes(
    [
      { path: "/cart", element: <CartPage /> },
      { path: "/orders", element: <p>Meus pedidos</p> },
      { path: "/catalog", element: <p>Catálogo</p> },
    ],
    "/cart",
  );
}

const lineOf = async (name: string) =>
  (await screen.findByRole("heading", { name })).closest("li") as HTMLElement;

const total = () => screen.getByText("Total").nextElementSibling as HTMLElement;

describe("CartPage", () => {
  it("deslogado: pede login e não busca o carrinho", async () => {
    // Sem handler de /cart: se buscasse, o teste falharia.
    server.use(storeSession.loggedOut());
    renderCart();

    expect(await screen.findByText("Entre para ver seu carrinho.")).toBeInTheDocument();
  });

  it("mostra as linhas com dados do produto, categoria e totais", async () => {
    setup();
    renderCart();

    const camisetaLine = await lineOf("Camiseta Neon");
    expect(within(camisetaLine).getByText(/R\$\s*258,00/)).toBeInTheDocument();
    expect(await within(camisetaLine).findByText("Camisetas")).toBeInTheDocument();
    expect(screen.getByText("3 itens")).toBeInTheDocument();
    // 699,00 + 2 × 129,00
    expect(total()).toHaveTextContent(/R\$\s*957,00/);
  });

  it("carrinho vazio leva ao catálogo", async () => {
    setup(cartOf());
    const user = userEvent.setup();
    const { router } = renderCart();

    await user.click(await screen.findByRole("button", { name: "Ver produtos" }));

    expect(router.state.location.pathname).toBe("/catalog");
  });

  it("produto que saiu do catálogo aparece como indisponível e pode ser removido", async () => {
    const missing = "00000000-0000-4000-8000-000000000999";
    const writes = setup(cartOf([ids.product, 1], [missing, 1]));
    const user = userEvent.setup();
    renderCart();

    await lineOf("Produto indisponível");
    expect(screen.getByRole("button", { name: /Comprar/ })).toBeDisabled();

    await user.click(screen.getByRole("button", { name: "Remover Produto indisponível" }));

    expect(screen.queryByText("Produto indisponível")).not.toBeInTheDocument();
    await waitFor(() => expect(writes).toEqual([`DELETE ${missing}`]));
  });

  it("+ e − atualizam a tela na hora e mandam só a quantidade final", async () => {
    const writes = setup();
    const user = userEvent.setup();
    renderCart();
    const line = await lineOf("Tênis Volt Runner");
    const increase = within(line).getByRole("button", { name: "Aumentar quantidade" });

    await user.click(increase);
    await user.click(increase);
    await user.click(increase);

    // Antes de qualquer resposta da API.
    expect(within(line).getByText("4")).toBeInTheDocument();
    expect(within(line).getByText(/R\$\s*2\.796,00/)).toBeInTheDocument();
    expect(screen.getByText("6 itens")).toBeInTheDocument();
    expect(writes).toEqual([]);

    await waitFor(() => expect(writes).toEqual([`PATCH ${ids.product} 4`]));
  });

  it("remover tira a linha na hora", async () => {
    const writes = setup();
    const user = userEvent.setup();
    renderCart();

    await user.click(await screen.findByRole("button", { name: "Remover Camiseta Neon" }));

    expect(screen.queryByRole("heading", { name: "Camiseta Neon" })).not.toBeInTheDocument();
    expect(screen.getByText("1 item")).toBeInTheDocument();
    await waitFor(() => expect(writes).toEqual([`DELETE ${ids.product2}`]));
  });

  it("falha ao atualizar mostra o erro e volta à quantidade salva", async () => {
    setup();
    server.use(
      http.patch(api("/cart/items/:productId"), () =>
        HttpResponse.json({ code: "INTERNAL", message: "Erro no servidor" }, { status: 500 }),
      ),
    );
    const user = userEvent.setup();
    renderCart();
    const line = await lineOf("Tênis Volt Runner");

    await user.click(within(line).getByRole("button", { name: "Aumentar quantidade" }));
    expect(within(line).getByText("2")).toBeInTheDocument();

    expect(await screen.findByRole("alert")).toHaveTextContent(/Não foi possível atualizar o carrinho/);
    await waitFor(() => expect(within(line).getByText("1")).toBeInTheDocument());
  });

  it("Comprar sincroniza o carrinho antes, manda cartão e Idempotency-Key e vai para /orders", async () => {
    const writes = setup();
    let orderBody: unknown;
    let key: string | null = null;
    server.use(
      http.post(api("/orders"), async ({ request }) => {
        writes.push("POST /orders");
        orderBody = await request.json();
        key = request.headers.get("Idempotency-Key");
        return HttpResponse.json(makeOrder(), { status: 201 });
      }),
    );
    const user = userEvent.setup();
    const { router, queryClient } = renderCart();
    const line = await lineOf("Tênis Volt Runner");

    await user.click(within(line).getByRole("button", { name: "Aumentar quantidade" }));
    await user.click(screen.getByRole("combobox", { name: "Cartão de teste" }));
    await user.click(await screen.findByRole("option", { name: /Final 0002/ }));
    await user.click(screen.getByRole("button", { name: /Comprar/ }));

    await waitFor(() => expect(router.state.location.pathname).toBe("/orders"));
    // O clique que esperava o debounce chega antes do pedido.
    expect(writes).toEqual([`PATCH ${ids.product} 2`, "POST /orders"]);
    expect(orderBody).toEqual({ cardLast4: "0002" });
    expect(key).toMatch(/^[0-9a-f-]{36}$/);
    expect(queryClient.getQueryData(["cart"])).toEqual({ items: [], totalQuantity: 0 });
  });

  it.each([
    [409, /não tem estoque suficiente/],
    [503, /sistema está ocupado/],
  ])("pedido recusado (%i) mostra a mensagem e fica no carrinho", async (status, message) => {
    setup();
    server.use(
      http.post(api("/orders"), () => HttpResponse.json({ code: "X", message: "x" }, { status })),
    );
    const user = userEvent.setup();
    const { router } = renderCart();
    await lineOf("Tênis Volt Runner");

    await user.click(screen.getByRole("button", { name: /Comprar/ }));

    expect(await screen.findByRole("alert")).toHaveTextContent(message);
    expect(router.state.location.pathname).toBe("/cart");
  });

  it("repetir depois de 503 reusa a mesma Idempotency-Key; mudar o carrinho troca", async () => {
    setup();
    const keys: (string | null)[] = [];
    server.use(
      http.post(api("/orders"), ({ request }) => {
        keys.push(request.headers.get("Idempotency-Key"));
        return HttpResponse.json({ code: "BUSY", message: "x" }, { status: 503 });
      }),
    );
    const user = userEvent.setup();
    renderCart();
    const line = await lineOf("Tênis Volt Runner");
    const buy = screen.getByRole("button", { name: /Comprar/ });

    await user.click(buy);
    await screen.findByRole("alert");
    await user.click(buy);
    await waitFor(() => expect(keys).toHaveLength(2));
    await user.click(within(line).getByRole("button", { name: "Aumentar quantidade" }));
    await user.click(buy);
    await waitFor(() => expect(keys).toHaveLength(3));

    expect(keys[1]).toBe(keys[0]);
    expect(keys[2]).not.toBe(keys[0]);
  });
});
