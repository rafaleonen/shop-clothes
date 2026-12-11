import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { describe, expect, it } from "vitest";
import { cartKeys } from "../../requests/cart";
import { getAccessToken } from "../../shared/api";
import { makeCart, makeSession } from "../../test/fixtures";
import { adminSession, storeSession } from "../../test/handlers";
import { renderRoutes } from "../../test/render";
import { api, server } from "../../test/server";
import { Layout } from "./layout";

const carlos = { name: "Carlos", email: "carlos@shop.local", role: "ADMIN" } as const;

function renderLayout() {
  return renderRoutes(
    [
      { path: "/", element: <Layout />, children: [{ index: true, element: <p>Início</p> }] },
      { path: "/admin", element: <p>Painel</p> },
    ],
    "/",
  );
}

async function chooseUser(name: RegExp) {
  const user = userEvent.setup();
  await user.click(await screen.findByRole("combobox", { name: "Usuário" }));
  await user.click(await screen.findByRole("option", { name }));
  return user;
}

const ready = () =>
  waitFor(() => expect(screen.getByRole("combobox", { name: "Usuário" })).toBeEnabled());

function navLinks() {
  const nav = screen.getByRole("navigation", { name: "Principal" });
  return within(nav).getAllByRole("link").map((link) => link.textContent);
}

describe("Header: login de desenvolvimento", () => {
  it("Logar só habilita depois de escolher um usuário", async () => {
    server.use(storeSession.loggedOut(), adminSession.loggedOut());
    renderLayout();

    const button = await screen.findByRole("button", { name: "Logar" });
    await ready();
    expect(button).toBeDisabled();

    await chooseUser(/Ana/);

    expect(button).toBeEnabled();
  });

  it("cliente entra na loja com a senha do seed; Sair encerra a sessão", async () => {
    let body: unknown;
    let loggedOut = false;
    server.use(
      storeSession.loggedOut(),
      adminSession.loggedOut(),
      http.post(api("/sessions/store"), async ({ request }) => {
        body = await request.json();
        return HttpResponse.json(makeSession({ name: "Ana", email: "ana@shop.local" }, "token-ana"));
      }),
      http.get(api("/cart"), () => HttpResponse.json(makeCart())),
      http.delete(api("/sessions/store"), () => {
        loggedOut = true;
        return new HttpResponse(null, { status: 204 });
      }),
    );
    renderLayout();
    await ready();

    const user = await chooseUser(/Ana/);
    await user.click(screen.getByRole("button", { name: "Logar" }));

    expect(await screen.findByRole("button", { name: "Sair" })).toBeEnabled();
    expect(body).toEqual({ email: "ana@shop.local", password: "senha123" });
    expect(getAccessToken("store")).toBe("token-ana");
    expect(screen.getByRole("combobox", { name: "Usuário" })).toBeDisabled();

    await user.click(screen.getByRole("button", { name: "Sair" }));

    expect(await screen.findByRole("button", { name: "Logar" })).toBeInTheDocument();
    expect(loggedOut).toBe(true);
    expect(getAccessToken("store")).toBeNull();
  });

  it("admin entra com a sessão do painel e vai para /admin", async () => {
    let storeLogin = false;
    let body: unknown;
    server.use(
      storeSession.loggedOut(),
      adminSession.loggedOut(),
      http.post(api("/sessions/store"), () => {
        storeLogin = true;
        return HttpResponse.json(makeSession(carlos));
      }),
      http.post(api("/sessions/admin"), async ({ request }) => {
        body = await request.json();
        return HttpResponse.json(makeSession(carlos, "token-admin"));
      }),
    );
    const { router } = renderLayout();
    await ready();

    const user = await chooseUser(/Carlos/);
    await user.click(screen.getByRole("button", { name: "Logar" }));

    await waitFor(() => expect(router.state.location.pathname).toBe("/admin"));
    expect(body).toEqual({ email: "carlos@shop.local", password: "senha123" });
    expect(getAccessToken("admin")).toBe("token-admin");
    expect(storeLogin).toBe(false);
  });

  it("sessão restaurada pelo cookie já mostra o usuário e Sair", async () => {
    server.use(storeSession.loggedIn({ name: "Bruno", email: "bruno@shop.local" }), adminSession.loggedOut());
    server.use(http.get(api("/cart"), () => HttpResponse.json(makeCart())));
    renderLayout();

    expect(await screen.findByRole("button", { name: "Sair" })).toBeInTheDocument();
    expect(screen.getByRole("combobox", { name: "Usuário" })).toHaveTextContent("Bruno");
  });

  it("falha no login mostra a mensagem e some ao trocar de usuário", async () => {
    server.use(
      storeSession.loggedOut(),
      adminSession.loggedOut(),
      http.post(api("/sessions/store"), () =>
        HttpResponse.json({ code: "INVALID_CREDENTIALS", message: "x" }, { status: 401 }),
      ),
    );
    renderLayout();
    await ready();

    const user = await chooseUser(/Ana/);
    await user.click(screen.getByRole("button", { name: "Logar" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Não foi possível entrar");

    await chooseUser(/Bruno/);

    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});

describe("Header: o que cada papel vê", () => {
  it("deslogado: Produtos e Pedidos, carrinho com 0 sem buscar a API", async () => {
    // Sem handler de /cart: se buscasse, o teste falharia.
    server.use(storeSession.loggedOut(), adminSession.loggedOut());
    renderLayout();
    await ready();

    expect(navLinks()).toEqual(["Produtos", "Pedidos"]);
    expect(screen.getByRole("button", { name: "Carrinho, 0 itens" })).toBeInTheDocument();
  });

  it("cliente: carrinho com a quantidade de produtos, que acompanha o cache", async () => {
    server.use(
      storeSession.loggedIn(),
      adminSession.loggedOut(),
      http.get(api("/cart"), () => HttpResponse.json(makeCart({ totalQuantity: 3 }))),
    );
    const { queryClient } = renderLayout();

    expect(await screen.findByRole("button", { name: "Carrinho, 3 itens" })).toBeInTheDocument();
    expect(navLinks()).toEqual(["Produtos", "Pedidos"]);

    // Ex.: "Adicionar ao carrinho" na página de produto grava o carrinho novo no cache.
    queryClient.setQueryData(cartKeys.all, makeCart({ totalQuantity: 1 }));

    expect(await screen.findByRole("button", { name: "Carrinho, 1 item" })).toBeInTheDocument();
  });

  it("admin: Painel administrativo no lugar de Pedidos e sem carrinho", async () => {
    // Sem handler de /cart: admin não busca carrinho.
    server.use(storeSession.loggedOut(), adminSession.loggedIn(carlos));
    renderLayout();

    expect(await screen.findByRole("button", { name: "Sair" })).toBeInTheDocument();
    expect(navLinks()).toEqual(["Produtos", "Painel administrativo"]);
    expect(screen.queryByRole("button", { name: /Carrinho/ })).not.toBeInTheDocument();
    expect(screen.getByRole("combobox", { name: "Usuário" })).toHaveTextContent("Carlos");
  });

  it("papel ADMIN numa sessão da loja também conta como admin", async () => {
    server.use(storeSession.loggedIn(carlos), adminSession.loggedOut());
    renderLayout();

    expect(await screen.findByRole("button", { name: "Sair" })).toBeInTheDocument();
    expect(navLinks()).toEqual(["Produtos", "Painel administrativo"]);
    expect(screen.queryByRole("button", { name: /Carrinho/ })).not.toBeInTheDocument();
  });

  it("Sair com sessão admin encerra a sessão do painel", async () => {
    let deleted = "";
    server.use(
      storeSession.loggedOut(),
      adminSession.loggedIn(carlos, "token-admin"),
      http.delete(api("/sessions/:audience"), ({ params }) => {
        deleted = String(params.audience);
        return new HttpResponse(null, { status: 204 });
      }),
    );
    const user = userEvent.setup();
    renderLayout();

    await user.click(await screen.findByRole("button", { name: "Sair" }));

    expect(await screen.findByRole("button", { name: "Logar" })).toBeInTheDocument();
    expect(deleted).toBe("admin");
    expect(getAccessToken("admin")).toBeNull();
    expect(navLinks()).toEqual(["Produtos", "Pedidos"]);
  });
});
