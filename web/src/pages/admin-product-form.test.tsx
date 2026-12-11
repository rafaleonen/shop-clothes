import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { describe, expect, it } from "vitest";
import { ids, makeCatalogProduct, makeCategory, makeProduct, makeStockLevel } from "../test/fixtures";
import { renderRoutes } from "../test/render";
import { api, server } from "../test/server";
import { AdminProductFormPage } from "./admin-product-form";

const categories = [
  makeCategory({ id: ids.category, name: "Calçados", slug: "calcados" }),
  makeCategory({ id: ids.category2, name: "Tênis", slug: "tenis", parentId: ids.category }),
];

/** Categorias e o registro das escritas (método + caminho + corpo). */
function setup() {
  const writes: { method: string; path: string; body: unknown }[] = [];
  const record = async (request: Request) => {
    const body = request.headers.get("content-type")?.includes("json") ? await request.json() : null;
    writes.push({ method: request.method, path: new URL(request.url).pathname, body });
  };
  server.use(http.get(api("/categories"), () => HttpResponse.json(categories)));
  return { writes, record };
}

function renderForm(path: string) {
  return renderRoutes(
    [
      { path: "/admin/products", element: <p>Lista de produtos</p> },
      { path: "/admin/products/:id", element: <AdminProductFormPage /> },
      { path: "/admin/stock/:id", element: <p>Ajuste de estoque</p> },
    ],
    path,
  );
}

const field = (label: RegExp) => screen.getByLabelText(label);

async function chooseCategory(name: RegExp) {
  const user = userEvent.setup();
  const trigger = screen.getByRole("combobox", { name: /Categoria/ });
  await waitFor(() => expect(trigger).toBeEnabled());
  await user.click(trigger);
  await user.click(await screen.findByRole("option", { name }));
}

async function fillNewProduct({ stock = "" } = {}) {
  const user = userEvent.setup();
  await user.type(field(/Nome do produto/), "Tênis Aurora");
  await user.type(field(/Descrição/), "Leve e confortável.");
  await chooseCategory(/Calçados › Tênis/);
  await user.type(field(/SKU/), "ten-aur-01");
  await user.type(field(/Preço/), "1.299,90");
  if (stock) await user.type(field(/Estoque inicial/), stock);
  return user;
}

describe("AdminProductFormPage: cadastro (/admin/products/new)", () => {
  it("mostra o formulário vazio, sem visibilidade e com estoque inicial", async () => {
    setup();
    renderForm("/admin/products/new");

    expect(screen.getByRole("heading", { name: "Cadastrar produto" })).toBeInTheDocument();
    expect(field(/Nome do produto/)).toHaveValue("");
    expect(field(/Estoque inicial/)).toBeInTheDocument();
    expect(screen.queryByText("Publicar na loja")).not.toBeInTheDocument();
    expect(screen.queryByText(/Estoque mínimo/)).not.toBeInTheDocument();
  });

  it("valida antes de enviar e limpa o erro ao corrigir o campo", async () => {
    // Sem handler de escrita: uma requisição faria o MSW falhar o teste.
    setup();
    const user = userEvent.setup();
    renderForm("/admin/products/new");

    await user.type(field(/SKU/), "x");
    await user.type(field(/Preço/), "abc");
    await user.click(screen.getByRole("button", { name: "Salvar produto" }));

    expect(screen.getByText("Informe o nome do produto.")).toBeInTheDocument();
    expect(screen.getByText("Selecione uma categoria.")).toBeInTheDocument();
    expect(screen.getByText("De 3 a 32 caracteres: letras, números e hífen.")).toBeInTheDocument();
    expect(screen.getByText("Informe um preço como 149,90.")).toBeInTheDocument();
    expect(field(/Nome do produto/)).toHaveAttribute("aria-invalid", "true");

    await user.type(field(/Nome do produto/), "Tênis");

    expect(screen.queryByText("Informe o nome do produto.")).not.toBeInTheDocument();
  });

  it("cria o produto, faz a entrada do estoque inicial e volta para a lista", async () => {
    const { writes, record } = setup();
    server.use(
      http.post(api("/products"), async ({ request }) => {
        await record(request);
        return HttpResponse.json(makeProduct({ id: ids.product2 }), { status: 201 });
      }),
      http.post(api("/stock/:id/restock"), async ({ request }) => {
        await record(request);
        return HttpResponse.json(makeStockLevel({ productId: ids.product2, onHand: 12 }));
      }),
    );
    const { router } = renderForm("/admin/products/new");

    const user = await fillNewProduct({ stock: "12" });
    await user.click(screen.getByRole("button", { name: "Salvar produto" }));

    await waitFor(() => expect(router.state.location.pathname).toBe("/admin/products"));
    expect(writes).toEqual([
      {
        method: "POST",
        path: "/products",
        body: {
          name: "Tênis Aurora",
          description: "Leve e confortável.",
          priceCents: 129990,
          categoryId: ids.category2,
          sku: "TEN-AUR-01",
        },
      },
      { method: "POST", path: `/stock/${ids.product2}/restock`, body: { quantity: 12 } },
    ]);
  });

  it("sem estoque inicial, não faz entrada", async () => {
    const { writes, record } = setup();
    server.use(
      http.post(api("/products"), async ({ request }) => {
        await record(request);
        return HttpResponse.json(makeProduct(), { status: 201 });
      }),
    );
    const { router } = renderForm("/admin/products/new");

    const user = await fillNewProduct();
    await user.click(screen.getByRole("button", { name: "Salvar produto" }));

    await waitFor(() => expect(router.state.location.pathname).toBe("/admin/products"));
    expect(writes.map((write) => write.path)).toEqual(["/products"]);
  });

  it("erro da API num campo aparece nele (ex.: SKU repetido)", async () => {
    setup();
    server.use(
      http.post(api("/products"), () =>
        HttpResponse.json(
          { code: "SKU_TAKEN", message: "Já existe um produto com este SKU", field: "sku" },
          { status: 409 },
        ),
      ),
    );
    const { router } = renderForm("/admin/products/new");

    const user = await fillNewProduct();
    await user.click(screen.getByRole("button", { name: "Salvar produto" }));

    expect(await screen.findByText("Já existe um produto com este SKU")).toBeInTheDocument();
    expect(field(/SKU/)).toHaveAttribute("aria-invalid", "true");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(router.state.location.pathname).toBe("/admin/products/new");
  });

  it("entrada de estoque falhou: avisa e salvar de novo não cria outro produto", async () => {
    const { writes, record } = setup();
    let restocks = 0;
    server.use(
      http.post(api("/products"), async ({ request }) => {
        await record(request);
        return HttpResponse.json(makeProduct({ id: ids.product2 }), { status: 201 });
      }),
      http.post(api("/stock/:id/restock"), async ({ request }) => {
        await record(request);
        restocks += 1;
        return restocks === 1
          ? HttpResponse.json({ code: "BUSY", message: "Recurso ocupado" }, { status: 503 })
          : HttpResponse.json(makeStockLevel({ productId: ids.product2, onHand: 5 }));
      }),
    );
    const { router } = renderForm("/admin/products/new");

    const user = await fillNewProduct({ stock: "5" });
    await user.click(screen.getByRole("button", { name: "Salvar produto" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      /Produto criado, mas a entrada do estoque inicial falhou: Recurso ocupado/,
    );

    await user.click(screen.getByRole("button", { name: "Salvar produto" }));

    await waitFor(() => expect(router.state.location.pathname).toBe("/admin/products"));
    expect(writes.map((write) => `${write.method} ${write.path}`)).toEqual([
      "POST /products",
      `POST /stock/${ids.product2}/restock`,
      `POST /stock/${ids.product2}/restock`,
    ]);
  });

  it("Cancelar volta para a lista sem salvar", async () => {
    setup();
    const user = userEvent.setup();
    const { router } = renderForm("/admin/products/new");

    await user.click(screen.getByRole("button", { name: "Cancelar" }));

    expect(router.state.location.pathname).toBe("/admin/products");
  });
});

describe("AdminProductFormPage: edição (/admin/products/:id)", () => {
  const product = makeCatalogProduct({
    categoryId: ids.category2,
    imageUrl: "https://cdn.test/tenis.webp",
  });

  function editSetup() {
    const context = setup();
    server.use(
      http.get(api("/products/:id"), ({ params }) =>
        params.id === ids.product
          ? HttpResponse.json(product)
          : HttpResponse.json({ code: "NOT_FOUND", message: "x" }, { status: 404 }),
      ),
      http.get(api("/stock/:id"), () => HttpResponse.json(makeStockLevel({ onHand: 7 }))),
      http.patch(api("/products/:id"), async ({ request }) => {
        await context.record(request);
        return HttpResponse.json(makeProduct());
      }),
    );
    return context;
  }

  it("carrega o produto: campos preenchidos, SKU só leitura e estoque atual", async () => {
    editSetup();
    const user = userEvent.setup();
    const { router } = renderForm(`/admin/products/${ids.product}`);

    expect(screen.getByLabelText("Carregando produto")).toBeInTheDocument();
    expect(await screen.findByRole("heading", { name: "Editar produto" })).toBeInTheDocument();
    expect(field(/Nome do produto/)).toHaveValue("Tênis Volt Runner");
    expect(field(/Preço/)).toHaveValue("699,00");
    expect(field(/SKU/)).toHaveAttribute("readonly");
    await waitFor(() =>
      expect(screen.getByRole("combobox", { name: /Categoria/ })).toHaveTextContent("Calçados › Tênis"),
    );
    expect(await screen.findByText("7 un. em estoque")).toBeInTheDocument();
    expect(screen.getByRole("switch", { name: "Publicar na loja" })).toBeChecked();
    expect(screen.queryByLabelText(/Estoque inicial/)).not.toBeInTheDocument();

    await user.click(screen.getByRole("link", { name: "Ajustar na página de estoque" }));
    expect(router.state.location.pathname).toBe(`/admin/stock/${ids.product}`);
  });

  it("salva as alterações (inclusive tirar de venda) e volta para a lista", async () => {
    const { writes } = editSetup();
    const user = userEvent.setup();
    const { router } = renderForm(`/admin/products/${ids.product}`);
    await screen.findByRole("heading", { name: "Editar produto" });
    await waitFor(() => expect(screen.getByRole("combobox", { name: /Categoria/ })).toBeEnabled());

    await user.clear(field(/Nome do produto/));
    await user.type(field(/Nome do produto/), "Tênis Volt Runner 2");
    await user.clear(field(/Preço/));
    await user.type(field(/Preço/), "599,90");
    await user.clear(field(/Descrição/));
    await user.click(screen.getByRole("switch", { name: "Publicar na loja" }));
    await user.click(screen.getByRole("button", { name: "Salvar produto" }));

    await waitFor(() => expect(router.state.location.pathname).toBe("/admin/products"));
    expect(writes).toEqual([
      {
        method: "PATCH",
        path: `/products/${ids.product}`,
        body: {
          name: "Tênis Volt Runner 2",
          description: "",
          priceCents: 59990,
          categoryId: ids.category2,
          active: false,
        },
      },
    ]);
  });

  it("remover a imagem manda imageUrl: null", async () => {
    const { writes } = editSetup();
    const user = userEvent.setup();
    renderForm(`/admin/products/${ids.product}`);
    await screen.findByRole("heading", { name: "Editar produto" });

    await user.click(screen.getByRole("button", { name: "Remover imagem" }));
    expect(screen.getByText("Arraste a imagem aqui")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Salvar produto" }));

    await waitFor(() => expect(writes).toHaveLength(1));
    expect(writes[0]?.body).toMatchObject({ imageUrl: null });
  });

  it("id inexistente mostra 'Produto não encontrado'", async () => {
    editSetup();
    renderForm("/admin/products/nao-existe");

    expect(await screen.findByRole("heading", { name: "Produto não encontrado" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Voltar para Produtos" })).toHaveAttribute("href", "/admin/products");
  });

  it("erro genérico ao salvar fica no aviso e mantém a página", async () => {
    editSetup();
    server.use(
      http.patch(api("/products/:id"), () =>
        HttpResponse.json({ code: "INTERNAL", message: "Erro no servidor" }, { status: 500 }),
      ),
    );
    const user = userEvent.setup();
    const { router } = renderForm(`/admin/products/${ids.product}`);
    await screen.findByRole("heading", { name: "Editar produto" });

    await user.click(screen.getByRole("button", { name: "Salvar produto" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Não foi possível salvar o produto: Erro no servidor",
    );
    expect(router.state.location.pathname).toBe(`/admin/products/${ids.product}`);
    expect(within(screen.getByRole("alert")).queryByText(/Produto criado/)).not.toBeInTheDocument();
  });
});
