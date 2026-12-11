# Requisições à API (`src/requests` + `src/shared/api`)

Como o web conversa com a API: tipos gerados do contrato, um cliente HTTP com autenticação por audience e, por recurso, funções, chaves de cache, `queryOptions` e hooks do TanStack Query (`@tanstack/react-query` v5).

```
src/
├── shared/api/                 # infraestrutura, igual para todos os recursos
│   ├── schema.d.ts             # GERADO do contracts/openapi.yaml (pnpm api:types); não editar
│   ├── openapi.ts              # ApiResponse / ApiBody / ApiQuery: atalhos sobre o schema.d.ts
│   ├── tokens.ts               # access token em memória por audience + aviso de sessão expirada
│   ├── http.ts                 # apiRequest: URL, Bearer, JSON/multipart, refresh no 401, ApiError
│   ├── api-error.ts            # ApiError (status, code, message, field, issues)
│   ├── query-client.ts         # QueryClient da aplicação (staleTime, retry)
│   └── index.ts
└── requests/
    └── <recurso>/              # uma pasta por grupo de rotas do contrato (tag do OpenAPI)
```

O `QueryClientProvider` envolve o router em `src/main.tsx`, com o `queryClient` de `shared/api`.

## Tipos: gerados do contrato

O `contracts/openapi.yaml` é a fonte (exportado pela api Node). `pnpm api:types` (em `web/`) roda o `openapi-typescript` e grava `src/shared/api/schema.d.ts`. **Mudou o contrato, rode de novo**: o `pnpm build` acusa o que quebrou.

Ninguém escreve tipo de API à mão. Cada recurso deriva os seus com os atalhos de `openapi.ts`:

```ts
type User = ApiResponse<"/users/me", "get">;                    // corpo do 200
type UploadedImage = ApiResponse<"/product/images", "post", 201>; // outro status de sucesso
type UpdateMeInput = ApiBody<"/users/me", "patch">;             // corpo JSON da requisição
type UsersQuery = ApiQuery<"/users", "get">;                    // query string
```

Path e método são checados: um path que não existe no contrato não compila. Só o que não vem do contrato é escrito à mão (ex.: o `idempotencyKey` do checkout, que no contrato é header).

## Cliente HTTP (`apiRequest`)

`apiRequest<T>(path, { method, query, body, headers, audience, signal })` devolve o JSON da resposta (`undefined` no 204).

- **URL:** `VITE_API_URL` (tipado em `src/env.d.ts`), padrão `http://localhost:8080`. Toda stack sobe na mesma porta, então trocar de stack não muda o web. Valores `undefined`, `null` e `""` em `query` são omitidos; listas viram texto antes (ex.: `productIds.join(",")`).
- **Corpo:** objeto vira JSON com `Content-Type: application/json`. `FormData` vai como está (multipart; o navegador põe o `Content-Type` com o boundary), usado no upload de imagem. Sem `body`, sem `Content-Type` (o Fastify recusa JSON vazio).
- **Headers extras:** `headers` (ex.: `Idempotency-Key`).
- **Erro:** resposta fora de 2xx vira `ApiError`. `code` e `message` vêm da API; `field` nos erros de domínio (422/409); `issues` no 400 de validação (`VALIDATION_ERROR`). Use `isApiError(error)` para estreitar o tipo.
- **`signal`:** o TanStack Query cancela a requisição quando a query deixa de ser usada; as funções de leitura repassam o `signal` do `queryFn`.
- Path params passam por `encodeURIComponent`.

### Autenticação por audience

Regras do projeto (AGENTS.md da raiz): o access token vale para uma audience (`store` = loja, `admin` = painel) e o refresh token fica num cookie HttpOnly, fora do alcance do JavaScript.

- `tokens.ts` guarda um access token por audience **em memória** (`getAccessToken` / `setAccessToken`). Nada de `localStorage`: um XSS não lê o token, e ao recarregar a página ele some e é renovado pelo refresh.
- Com `audience`, o `apiRequest` manda `Authorization: Bearer <token>`. Sem `audience`, a requisição é pública (leituras do catálogo).
- **401 com `audience`:** `refreshSession(audience)` chama `POST /sessions/{audience}/refresh` (`credentials: "include"`, para o navegador mandar o cookie), guarda o novo access token e a requisição é repetida **uma vez**.
- Vários 401 ao mesmo tempo dividem **um** refresh (`pendingRefresh`): o refresh token é rotacionado e o reuso revoga a família inteira, então dois refreshes concorrentes derrubariam a sessão.
- **Refresh recusado:** o token da audience é limpo e, se havia um (alguém estava logado), quem se inscreveu em `onSessionExpired` é avisado; a requisição original termina em `ApiError` 401. Sem token antes (ex.: restaurar a sessão ao abrir a página sem cookie) não há aviso: ninguém estava logado. Falha de rede no refresh também não conta como sessão expirada.
- Toda requisição vai com `credentials: "include"`. A api tem CORS com `credentials: true`; o cookie só é enviado onde o `path` dele bate (`/sessions/{audience}`).

### Sessão na tela

O recurso de sessões guarda no cache, por audience, o usuário logado (ou `null`):

- **Restaurar:** a query da sessão chama o refresh na primeira leitura. Com cookie válido, volta logado depois de recarregar a página. Não fica velha sozinha (`staleTime: Infinity`, sem retry): só muda por login, signup, logout ou sessão expirada.
- **Login, signup e logout** gravam (ou limpam) o access token em `tokens.ts` e, no cache, trocam o usuário e **zeram o resto das queries** (`resetQueries`), que podem ter dados do usuário anterior (perfil, carrinho, pedidos). Reset, e não remove: as queries em uso na tela buscam de novo em vez de ficarem presas no carregamento. O logout limpa o token local mesmo se a API falhar.
- **Expirada:** o hook da sessão se inscreve em `onSessionExpired` e, quando o refresh é recusado no meio do uso, desloga na tela do mesmo jeito.

### QueryClient

`staleTime` de 30 s. `retry`: até 2 novas tentativas, mas nunca em 4xx (repetir não muda a resposta, e o 401 já passou pelo refresh). Erros 5xx e de rede são repetidos. Mutations não repetem sozinhas.

## Um recurso em `requests/<recurso>/`

Cinco arquivos, mais um `index.ts` que exporta tudo. Os componentes (e os outros recursos) importam só do `index.ts`.

| Arquivo | Conteúdo |
| --- | --- |
| `<recurso>.types.ts` | Tipos derivados do contrato (`ApiResponse`, `ApiBody`, `ApiQuery`) |
| `<recurso>.api.ts` | Uma função por endpoint, sem React: chama `apiRequest` com path, método, `audience` e `signal`. Útil fora de componentes (loaders do router, testes) |
| `<recurso>.keys.ts` | Fábrica de chaves de cache, hierárquica: tudo começa em `["<recurso>"]`, depois `list`/`detail`/... Invalidar um prefixo pega tudo abaixo dele |
| `<recurso>.queries.ts` | `queryOptions` / `infiniteQueryOptions`: chave + `queryFn` + `enabled` num só lugar. Servem para `useQuery`, `prefetchQuery`, `ensureQueryData` e `setQueryData` com o tipo certo |
| `<recurso>.hooks.ts` | Hooks finos das leituras (`useQuery(xQueryOptions())`) e as mutations, com a atualização de cache |

Regras:

- Hooks e funções ficam em `.ts` (nenhum `.tsx`): a regra do projeto de "`.tsx` só exporta componentes" vale aqui também.
- **Audience:** a de cada rota segue o contrato (`security`) e o `ARCHITECTURE.md` da api. Rotas do usuário logado (`/me`, carrinho, checkout) usam `store`; consultas e escrita do painel, `admin`; leituras do catálogo são públicas. Quando a mesma informação tem rota na loja e no painel (ex.: pedidos), as chaves de cache ficam separadas (`["orders","me",…]` e `["orders","admin",…]`).
- **Parâmetro que pode estar vazio** (id, slug, e-mail, lista de ids) usa `enabled`, para não chamar a API com `""`. Buscas por texto normalizam antes de montar a chave (aparar, caixa), para o mesmo valor cair na mesma entrada do cache.
- **Paginação por cursor** (`{ items, pageSize, nextCursor }`) usa `infiniteQueryOptions` com `initialPageParam: undefined` e `getNextPageParam: (last) => last.nextCursor ?? undefined` (`null` = última página). O tipo dos filtros omite o `cursor`, que é controlado pela query. Listagem sem paginação é uma query comum.
- **Mutations e cache:**
  - Resposta com a entidade completa: grava com `setQueryData` (sem refetch) e invalida listas e buscas que podem ter mudado. Se a API devolve o recurso inteiro a cada alteração (ex.: carrinho), basta o `setQueryData`.
  - Resposta com formato diferente do que está no cache (ex.: o produto do painel não traz o `inStock` do catálogo): não grava pela metade, invalida.
  - Delete: `removeQueries` no detalhe e invalida as listas.
  - Efeitos em outros recursos são invalidados também, importando as chaves do `index.ts` do outro recurso (ex.: checkout esvazia o carrinho e muda o `inStock` dos produtos; ajuste de estoque muda o `inStock`).
- **Idempotência:** quando a rota aceita `Idempotency-Key`, a chave entra no input da função como obrigatória. Quem chama gera uma por tentativa (ex.: `crypto.randomUUID()` ao abrir a tela) e a reusa no reenvio; gerar dentro da função criaria uma chave nova a cada clique e anularia a proteção.
- **Upload:** a função recebe o `File` e monta o `FormData` (campo do contrato, ex.: `file`).

## Exemplos

```tsx
import { isApiError } from "../shared/api";
import { useUpdateMe, useUsers } from "../requests/users";

function Customers() {
  const { data, fetchNextPage, hasNextPage, isFetchingNextPage } = useUsers({ role: "CUSTOMER" });
  const customers = data?.pages.flatMap((page) => page.items) ?? [];
  // ...
}

function ProfileForm() {
  const updateMe = useUpdateMe();
  const fieldError =
    isApiError(updateMe.error) && updateMe.error.field ? updateMe.error.message : undefined;

  return <form onSubmit={() => updateMe.mutate({ name: "Novo nome" })}>{/* ... */}</form>;
}
```

Fora de componentes (ex.: `loader` do React Router), com o mesmo cache:

```ts
import { queryClient } from "../shared/api";
import { categoriesQueryOptions } from "../requests/categories";

export const loader = () => queryClient.ensureQueryData(categoriesQueryOptions({ parentId: "root" }));
```

## Adicionar um recurso novo

1. Confirmar que `schema.d.ts` está em dia (`pnpm api:types`).
2. Criar `requests/<recurso>/` com os cinco arquivos e o `index.ts`, copiando um recurso parecido (com ou sem paginação, público ou autenticado).
3. Conferir no contrato o status de sucesso (200, 201, 204), a `audience` e os headers de cada rota.
4. `pnpm build` e `pnpm lint` em `web/`.
