import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { describe, expect, it } from "vitest";
import { ids, makeCart, makeCatalogProduct, makeCategory } from "../test/fixtures";
import { storeSession } from "../test/handlers";
import { renderRoutes } from "../test/render";
import { api, server } from "../test/server";
import { ProductPage } from "./product";

function renderProduct(id: string = ids.product) {
  return renderRoutes(
    [
      { path: "/products/:id", element: <ProductPage /> },
      { path: "/catalog", element: <p>Catálogo</p> },
      { path: "/cart", element: <p>Carrinho</p> },
    ],
    `/products/${id}`,
  );
}

function productHandler(override: Parameters<typeof makeCatalogProduct>[0] = {}) {
  return http.get(api("/products/:id"), () => HttpResponse.json(makeCatalogProduct(override)));
}

const categoryHandler = http.get(api("/categories/:id"), () => HttpResponse.json(makeCategory()));

describe("ProductPage", () => {
  it("mostra o produto com preço, categoria e estoque", async () => {
    server.use(productHandler(), categoryHandler, storeSession.loggedOut());
    renderProduct();

    expect(screen.getByLabelText("Carregando produto")).toBeInTheDocument();
    expect(await screen.findByRole("heading", { name: "Tênis Volt Runner" })).toBeInTheDocument();
    expect(screen.getByText(/R\$\s*699,00/)).toBeInTheDocument();
    expect(screen.getByText("Em estoque")).toBeInTheDocument();
    expect(await screen.findByRole("link", { name: "Tênis" })).toHaveAttribute(
      "href",
      `/catalog?category=${ids.category}`,
    );
  });

  it("esgotado: alerta e botão desabilitado", async () => {
    server.use(productHandler({ inStock: false }), categoryHandler, storeSession.loggedIn());
    renderProduct();

    expect(await screen.findByText("Este produto está esgotado no momento")).toBeInTheDocument();
    expect(screen.getByText("Produto indisponível")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Adicionar ao carrinho/ })).toBeDisabled();
    expect(screen.queryByRole("group", { name: "Quantidade" })).not.toBeInTheDocument();
  });

  it.each([400, 404])("id inválido (%i) mostra a página 404", async (status) => {
    server.use(
      http.get(api("/products/:id"), () =>
        HttpResponse.json({ code: "NOT_FOUND", message: "x" }, { status }),
      ),
      storeSession.loggedOut(),
    );
    renderProduct("nao-existe");

    expect(await screen.findByText("Erro 404")).toBeInTheDocument();
  });

  it("erro do servidor permite tentar de novo", async () => {
    let calls = 0;
    server.use(
      http.get(api("/products/:id"), () => {
        calls += 1;
        return calls === 1
          ? HttpResponse.json({ code: "INTERNAL", message: "Falhou" }, { status: 500 })
          : HttpResponse.json(makeCatalogProduct());
      }),
      categoryHandler,
      storeSession.loggedOut(),
    );
    renderProduct();

    await userEvent.click(await screen.findByRole("button", { name: "Tentar de novo" }));

    expect(await screen.findByRole("heading", { name: "Tênis Volt Runner" })).toBeInTheDocument();
  });

  it("deslogado: compra desabilitada com instrução de login", async () => {
    server.use(productHandler(), categoryHandler, storeSession.loggedOut());
    renderProduct();

    const button = await screen.findByRole("button", { name: /Entre para comprar/ });
    expect(button).toBeDisabled();
    expect(await screen.findByText(/Selecione um usuário e clique em/)).toBeInTheDocument();
    expect(button).toHaveAccessibleDescription(/para adicionar ao carrinho/);
    expect(screen.getByRole("button", { name: "Aumentar quantidade" })).toBeDisabled();
  });

  it("logado: adiciona a quantidade escolhida ao carrinho", async () => {
    let body: unknown;
    server.use(
      productHandler(),
      categoryHandler,
      storeSession.loggedIn(),
      http.post(api("/cart/items"), async ({ request }) => {
        body = await request.json();
        return HttpResponse.json(makeCart({ totalQuantity: 2 }));
      }),
    );
    const user = userEvent.setup();
    renderProduct();

    const button = await screen.findByRole("button", { name: /Adicionar ao carrinho/ });
    await waitFor(() => expect(button).toBeEnabled());
    await user.click(screen.getByRole("button", { name: "Aumentar quantidade" }));
    await user.click(button);

    expect(await screen.findByText(/Adicionado ao carrinho/)).toBeInTheDocument();
    expect(body).toEqual({ productId: ids.product, quantity: 2 });
    expect(screen.queryByText(/Selecione um usuário/)).not.toBeInTheDocument();
  });

  it("sessão vencida ao adicionar: volta ao estado deslogado com a instrução", async () => {
    server.use(
      productHandler(),
      categoryHandler,
      storeSession.loggedIn(),
      http.post(api("/cart/items"), () =>
        HttpResponse.json({ code: "UNAUTHORIZED", message: "x" }, { status: 401 }),
      ),
    );
    const user = userEvent.setup();
    renderProduct();

    const button = await screen.findByRole("button", { name: /Adicionar ao carrinho/ });
    await waitFor(() => expect(button).toBeEnabled());
    // O apiRequest tenta renovar a sessão no 401; o cookie já não vale. A sessão expira,
    // o cache do usuário é zerado e a página recarrega o produto já deslogada.
    server.use(storeSession.loggedOut());
    await user.click(button);

    expect(await screen.findByRole("button", { name: /Entre para comprar/ })).toBeDisabled();
    expect(await screen.findByText(/Selecione um usuário e clique em/)).toBeInTheDocument();
  });
});
