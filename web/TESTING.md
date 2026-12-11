# Testes do web

Testes automatizados da camada que fala com a API: o cliente HTTP, os hooks de `src/requests` e as páginas que usam esses hooks. Componentes puramente visuais (`shared/ui`, design system) não têm teste automatizado: são conferidos na vitrine `/ui`.

## Como rodar

```sh
pnpm test        # roda tudo uma vez (CI, antes de commitar)
pnpm test:watch  # modo watch durante o desenvolvimento
pnpm exec vitest run src/pages/product.test.tsx   # um arquivo só
```

`pnpm build` também faz o type-check dos testes e dos helpers de `src/test/` (o `tsc` inclui `src`), e `pnpm lint` passa neles.

## Ferramentas

| Ferramenta | Papel |
| --- | --- |
| [Vitest](https://vitest.dev) | Runner, configurado no bloco `test` de `vite.config.ts` (mesmos plugins e resolução do app). |
| jsdom | DOM do ambiente padrão. |
| [Testing Library](https://testing-library.com) (`react`, `user-event`, `jest-dom`) | Renderiza e interage como o usuário, consultando por papel e texto acessível. |
| [MSW](https://mswjs.io) | Intercepta o `fetch` e responde como a API. Os testes passam pelo `apiRequest` de verdade, com URL, headers, refresh no 401 e `ApiError`. |

## O que é testado e por quê

| Camada | Arquivos | O que garante |
| --- | --- | --- |
| Cliente HTTP | `shared/api/http.test.ts`, `shared/api/query-client.test.ts` | URL e query string, corpo JSON e multipart, `Bearer` só com audience e do token certo, 204, `ApiError` com `code`, `field` e `issues`. No 401: renova a sessão uma vez (compartilhada entre requisições simultâneas) e repete. Refresh recusado só expira a sessão se havia token. Retry do QueryClient nunca repete 4xx. |
| Sessões | `requests/sessions/sessions.test.tsx` | Restaurar pelo cookie. Sem cookie, fica `null` sem apagar o cache público. Login e cadastro guardam o token e trocam de usuário, zerando o cache do anterior. Logout limpa tudo mesmo se a API falhar. Expiração no meio do uso desloga. |
| Recursos | `requests/{cart,orders,stock,products,users,categories}/*.test.ts` | Contrato de cada requisição (método, caminho, corpo, headers como `Idempotency-Key`, audience) e o efeito no cache: o que é gravado (`setQueryData`), o que é invalidado e o que **não** é, o que é removido, as normalizações (SKU, e-mail), o `enabled` e a paginação por cursor. No `useCartEditor`: cache otimista antes da resposta, debounce que manda só a última quantidade, resposta desatualizada que não sobrescreve a tela, volta ao carrinho da API em erro, `flush` e envio ao desmontar. |
| Páginas | `pages/product.test.tsx`, `pages/catalog.test.tsx`, `pages/cart.test.tsx`, `pages/orders.test.tsx`, `components/layout/layout.test.tsx`, `components/layout/dashboard-layout.test.tsx`, `pages/admin-customers.test.tsx`, `pages/admin-orders.test.tsx`, `pages/admin-products.test.tsx`, `pages/admin-product-form.test.tsx`, `pages/admin-stock.test.tsx`, `pages/admin-stock-adjust.test.tsx`, `pages/admin-stock-entry.test.tsx` | Estados de tela: carregando, erro com "Tentar de novo", 404, esgotado e lista vazia. Compra bloqueada sem login. Adicionar ao carrinho com a quantidade escolhida. Filtro de categoria na URL e na requisição. "Carregar mais". Carrinho: pede login, +/− e remover mudam a tela na hora, erro volta à quantidade salva e Comprar sincroniza antes, envia cartão e `Idempotency-Key` (a mesma ao repetir, outra se o carrinho mudar) e vai para `/orders`. Pedidos: só do usuário logado, status da API na tag, histórico buscado só ao expandir o card, "Carregar mais", lista vazia e atualização a cada minuto só enquanto houver pedido `PENDING` ou `SHIPPED` (com o acompanhamento do card aberto atualizado quando o status muda). Header: login de desenvolvimento (cliente na sessão `store`, admin na `admin` indo para `/admin`), links e carrinho conforme o papel, contagem do carrinho. Painel: sem sessão `admin` volta para `/`; Sair no aside encerra a sessão e volta para `/`. Clientes do painel: busca com debounce em `?search=` (URL substituída, sem empilhar histórico) e enviada à API, anterior/próxima por cursor, busca nova volta à página 1. Pedidos do painel: o mesmo para `?search=` (enviado sem o `#`) e paginação; status na tag e "Enviar" só habilitado para `PAID`, ainda sem chamar a API. Produtos do painel: busca e paginação iguais, categoria, valor em estoque (`GET /stock` só dos produtos da página, sem derrubar a lista se falhar), Criar e Editar levando ao formulário. Formulário de produto: `new` cadastra (validação antes de enviar, entrada do estoque inicial, erro da API no campo, falha só na entrada sem recriar o produto) e `:id` edita (campos carregados, SKU só leitura, PATCH com `active`, remover imagem manda `imageUrl: null`, 404). O envio de arquivo é coberto em `products.api.test.ts` (ambiente node). Estoque do painel: `?search=`, cursor e `pageSize` enviados ao `GET /stock/overview`, colunas sem dado na API com "—" (e SKU e nome com "—" quando o overview vem com `product: null`), Ajustar leva a `/admin/stock/{id}`, "Registrar entrada" do topo leva a `/admin/stock/entry` e erro com "Tentar de novo". Ajuste de estoque: produto e saldo pelo id da rota, entrada (`restock`) e saída (`write-off`, limitada ao disponível) mandando só `quantity` e voltando à lista, 409 sem sair da página, últimas 5 movimentações do extrato, 404 e erro com "Tentar de novo". Entrada em lote: busca com debounce em `GET /products?loadStock=true` (campo vazio não busca), disponível de cada resultado, produto sem registro de estoque não entra, já adicionado fica marcado, botão só habilitado com alguma quantidade maior que zero, `POST /stock/restock/batch` só com essas linhas (motivo, nota fiscal e data não vão), volta à lista e erro sem perder o lote. |

O que fica de fora de propósito:

- **Componentes visuais de `shared/ui`:** a vitrine `/ui` e o Pencil cobrem a aparência.
- **Fluxo ponta a ponta com a API real:** é papel do `e2e/` na raiz do monorepo.
- **Páginas ainda com dados de mentira** (painel admin: visão geral): recebem teste quando forem ligadas à API.

## Estrutura

Os testes ficam ao lado do código (`arquivo.test.ts(x)`). Helpers compartilhados ficam em `src/test/`:

| Arquivo | Conteúdo |
| --- | --- |
| `setup.ts` | Carregado antes de cada arquivo. Matchers do jest-dom, ciclo de vida do MSW (`onUnhandledFrame: "error"`), `cleanup`, tokens zerados depois de cada teste e polyfills que o Radix precisa no jsdom (`hasPointerCapture`, `scrollIntoView`, `ResizeObserver`). |
| `server.ts` | `server` do MSW (sem handlers fixos) e `api(path)`, que monta a URL completa. Nos testes, `VITE_API_URL` é `http://api.test`. |
| `fixtures.ts` | `ids` estáveis e fábricas tipadas pelo contrato: `makeUser`, `makeSession`, `makeCategory`, `makeProduct`, `makeCatalogProduct`, `makePage`, `makeCart`, `makeOrder` e `makeStockLevel`. Sobrescreva só o que importa: `makeCatalogProduct({ inStock: false })`. |
| `handlers.ts` | Handlers reaproveitados da restauração de sessão ao abrir a página: `storeSession` e `adminSession`, cada um com `loggedOut()` e `loggedIn(user, token)`. |
| `render.tsx` | `createTestQueryClient()` (sem retry e com cache isolado por teste), `renderQueryHook(hook)`, que devolve também o `queryClient`, e `renderRoutes(routes, path)`, que usa um router em memória e devolve o `router` para conferir a URL. |

## Convenções

- **Um `server.use(...)` por teste**, com só os handlers que ele usa. Uma requisição sem handler falha o teste (`onUnhandledFrame: "error"`), o que pega chamadas inesperadas. Por isso "não faz requisição" se testa só com a ausência de handler.
- **Página que usa `useSession` precisa do refresh:** inclua `storeSession.loggedOut()` ou `storeSession.loggedIn()` (e `adminSession` para o header, que restaura as duas, e para o painel).
- **Confira o que chegou na API** guardando a requisição no handler (`body = await request.json()`, `request.headers.get(...)`, `new URL(request.url).searchParams`), em vez de mockar o módulo `*.api.ts`.
- **Cache:** semeie com `queryClient.setQueryData(key, ...)` e confira com `getQueryData` (gravado) ou `getQueryState(key)?.isInvalidated` (invalidado). Use as factories de chaves (`productsKeys.detail(id)`), não arrays soltos.
- **Mock com estado quando a API devolve o recurso inteiro** (ex.: carrinho): PATCH e DELETE alteram uma variável do teste e devolvem tudo. Um mock que responde só o item alterado esconde bugs (e cria outros).
- **Nada pendente ao terminar o teste:** timers de debounce e requisições ainda em andamento caem nos handlers do teste seguinte. Termine com `flush()` ou espere a requisição (`waitFor`).
- **Polling (`refetchInterval`):** use `vi.useFakeTimers({ shouldAdvanceTime: true })` e avance com `await act(() => vi.advanceTimersByTimeAsync(ms))`; volte com `vi.useRealTimers()` no `afterEach`. Confira também que a busca **para** (avance mais e veja que o contador não muda).
- **Requisições simultâneas chegam em qualquer ordem:** compare ordenado (`[...writes].sort()`).
- **Asserções depois de `mutateAsync` ou `fetchNextPage`** que leem `result.current` vão em `waitFor`: o re-render chega um tick depois.
- **`FormData` (upload) roda no ambiente node:** o `FormData` do jsdom não é aceito pelo `fetch` do Node. Comece o arquivo com `// @vitest-environment node` (ver `products.api.test.ts`). Não chame `server.listen()` no arquivo: o `setup.ts` já faz isso.
- **Consultas por papel e nome acessível** (`getByRole("button", { name: /Adicionar/ })`). Se um elemento não é encontrável assim, provavelmente falta acessibilidade no componente.
- Nomes dos testes e comentários em português; identificadores em inglês.

## Como escrever um teste novo

Hook de requisição:

```ts
it("grava o detalhe e invalida as listas", async () => {
  server.use(http.patch(api("/categories/:id"), () => HttpResponse.json(makeCategory({ name: "Novo" }))));
  const { result, queryClient } = renderQueryHook(() => useUpdateCategory());
  queryClient.setQueryData(categoriesKeys.list({}), []);

  await act(() => result.current.mutateAsync({ id: ids.category, input: { name: "Novo" } }));

  expect(queryClient.getQueryData(categoriesKeys.detail(ids.category))).toMatchObject({ name: "Novo" });
  expect(queryClient.getQueryState(categoriesKeys.list({}))?.isInvalidated).toBe(true);
});
```

Página:

```tsx
it("mostra o produto", async () => {
  server.use(
    http.get(api("/products/:id"), () => HttpResponse.json(makeCatalogProduct())),
    http.get(api("/categories/:id"), () => HttpResponse.json(makeCategory())),
    storeSession.loggedOut(),
  );
  renderRoutes([{ path: "/products/:id", element: <ProductPage /> }], `/products/${ids.product}`);

  expect(await screen.findByRole("heading", { name: "Tênis Volt Runner" })).toBeInTheDocument();
});
```

Ao ligar uma página nova à API, teste ao menos: carregando, sucesso, erro (com "Tentar de novo" se houver), vazio e o que muda com e sem login.
