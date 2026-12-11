import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { describe, expect, it } from "vitest";
import { makePage, makeUser } from "../test/fixtures";
import { renderRoutes } from "../test/render";
import { api, server } from "../test/server";
import { AdminCustomersPage } from "./admin-customers";

const customer = (n: number, override: Parameters<typeof makeUser>[0] = {}) =>
  makeUser({
    id: `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`,
    name: `Cliente ${n}`,
    email: `cliente${n}@shop.local`,
    ...override,
  });

/** API de clientes que registra cada requisição; `pages` por cursor ("" = primeira). */
function customersApi(pages: Record<string, ReturnType<typeof makePage>>) {
  const requests: URLSearchParams[] = [];
  server.use(
    http.get(api("/users"), ({ request }) => {
      const params = new URL(request.url).searchParams;
      requests.push(params);
      return HttpResponse.json(pages[params.get("cursor") ?? ""] ?? makePage([]));
    }),
  );
  return requests;
}

function renderCustomers(path = "/admin/customers") {
  return renderRoutes([{ path: "/admin/customers", element: <AdminCustomersPage /> }], path);
}

const rows = () => within(screen.getByRole("table")).getAllByRole("row").slice(1);
const searchBox = () => screen.getByRole("searchbox", { name: "Buscar por nome, telefone ou email" });

describe("AdminCustomersPage", () => {
  it("lista os clientes da API com telefone e e-mail", async () => {
    const requests = customersApi({
      "": makePage([customer(1, { phone: "11984213307" }), customer(2, { phone: null })]),
    });
    renderCustomers();

    expect(screen.getByLabelText("Carregando clientes")).toBeInTheDocument();
    const [first, second] = await waitFor(() => {
      const found = rows();
      expect(found).toHaveLength(2);
      return found;
    });
    expect(within(first).getByText("Cliente 1")).toBeInTheDocument();
    expect(within(first).getByRole("link", { name: "(11) 98421-3307" })).toHaveAttribute("href", "tel:+5511984213307");
    expect(within(first).getByRole("link", { name: "cliente1@shop.local" })).toHaveAttribute(
      "href",
      "mailto:cliente1@shop.local",
    );
    expect(within(second).getByText("—")).toBeInTheDocument();
    expect(screen.queryByRole("columnheader", { name: "ID" })).not.toBeInTheDocument();
    expect(Object.fromEntries(requests[0]!)).toEqual({ role: "CUSTOMER", pageSize: "10" });
  });

  it("busca: leva o texto para ?search= e para a API depois do debounce", async () => {
    const requests = customersApi({ "": makePage([customer(1)]) });
    const user = userEvent.setup();
    const { router } = renderCustomers();
    await waitFor(() => expect(rows()).toHaveLength(1));

    await user.type(searchBox(), "ana");

    // Uma requisição só, com o texto completo.
    await waitFor(() => expect(router.state.location.search).toBe("?search=ana"));
    await waitFor(() => expect(requests).toHaveLength(2));
    expect(requests[1]?.get("search")).toBe("ana");
    // A URL é substituída, não empilha uma entrada por letra.
    expect(router.state.historyAction).toBe("REPLACE");
  });

  it("apagar a busca tira o parâmetro da URL", async () => {
    customersApi({ "": makePage([customer(1)]) });
    const user = userEvent.setup();
    const { router } = renderCustomers("/admin/customers?search=ana");
    await waitFor(() => expect(rows()).toHaveLength(1));

    await user.clear(searchBox());

    await waitFor(() => expect(router.state.location.search).toBe(""));
  });

  it("abrir com ?search= já preenche o campo e filtra na API", async () => {
    const requests = customersApi({ "": makePage([]) });
    renderCustomers("/admin/customers?search=bruno");

    expect(searchBox()).toHaveValue("bruno");
    expect(await screen.findByText("Nenhum cliente encontrado para “bruno”.")).toBeInTheDocument();
    expect(requests[0]?.get("search")).toBe("bruno");
  });

  it("anterior/próxima navegam pelos cursores", async () => {
    const requests = customersApi({
      "": makePage([customer(1)], "c2"),
      c2: makePage([customer(2)], "c3"),
      c3: makePage([customer(3)]),
    });
    const user = userEvent.setup();
    renderCustomers();
    const previous = () => screen.getByRole("button", { name: "Página anterior" });
    const next = () => screen.getByRole("button", { name: "Próxima página" });

    expect(await screen.findByText("Cliente 1")).toBeInTheDocument();
    expect(previous()).toBeDisabled();

    await user.click(next());
    expect(await screen.findByText("Cliente 2")).toBeInTheDocument();
    expect(screen.getByText(/Página 2/)).toBeInTheDocument();
    await user.click(next());
    expect(await screen.findByText("Cliente 3")).toBeInTheDocument();
    // Última página: sem próximo cursor.
    expect(next()).toBeDisabled();

    await user.click(previous());
    expect(await screen.findByText("Cliente 2")).toBeInTheDocument();
    // Voltar usa o cursor guardado (o QueryClient de teste não tem staleTime, então a
    // página 2 é buscada de novo; no app, com 30 s de staleTime, vem do cache).
    expect(requests.map((params) => params.get("cursor"))).toEqual([null, "c2", "c3", "c2"]);
  });

  it("busca nova volta para a primeira página", async () => {
    const requests = customersApi({
      "": makePage([customer(1)], "c2"),
      c2: makePage([customer(2)]),
    });
    const user = userEvent.setup();
    renderCustomers();

    await user.click(await screen.findByRole("button", { name: "Próxima página" }));
    expect(await screen.findByText("Cliente 2")).toBeInTheDocument();
    await user.type(searchBox(), "x");

    expect(await screen.findByText(/Página 1/)).toBeInTheDocument();
    await waitFor(() => expect(requests.at(-1)?.get("search")).toBe("x"));
    expect(requests.at(-1)?.has("cursor")).toBe(false);
  });

  it("sem clientes e sem busca", async () => {
    customersApi({ "": makePage([]) });
    renderCustomers();

    expect(await screen.findByText("Nenhum cliente cadastrado.")).toBeInTheDocument();
  });

  it("erro permite tentar de novo", async () => {
    let calls = 0;
    server.use(
      http.get(api("/users"), () => {
        calls += 1;
        return calls === 1
          ? HttpResponse.json({ code: "INTERNAL", message: "x" }, { status: 500 })
          : HttpResponse.json(makePage([customer(1)]));
      }),
    );
    const user = userEvent.setup();
    renderCustomers();

    await user.click(await screen.findByRole("button", { name: "Tentar de novo" }));

    expect(await screen.findByText("Cliente 1")).toBeInTheDocument();
  });
});
