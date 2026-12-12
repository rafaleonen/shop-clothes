# Testes

Vitest, configurado em `vitest.config.ts` com três projetos, separados pelo sufixo do arquivo:

| Sufixo | Projeto | Comando | Onde fica |
| --- | --- | --- | --- |
| `*.spec.ts` | unit | `pnpm test` | ao lado do código (`src/domain/value-objects/money.vo.spec.ts`) |
| `*.int.spec.ts` | integration | `pnpm test:int` | ao lado do código (`src/infrastructure/redis/repositories/redis-cart.repository.int.spec.ts`); Testcontainers quando precisar de banco/fila |
| `*.e2e.spec.ts` | e2e | `pnpm test:e2e` | `test/e2e/`; arquivos rodam em série |

`pnpm test:all` roda os três; `pnpm test:watch` roda em modo watch. Os aliases `@/` (`src/`) e `@test/` (`test/`) funcionam nos testes.

**Todo teste fica ao lado do arquivo que testa**, seja unit ou integração: o sufixo, e não a pasta, define o projeto do Vitest. Quem testa um adaptador (`redis-cart.repository.ts`) é o `redis-cart.repository.int.spec.ts` na mesma pasta; uma rota (`health.routes.ts`) é testada por `health.int.spec.ts` em `presentation/routes`. A pasta `test/` guarda só o que é compartilhado entre testes (helpers, factories, repositórios em memória, fakes) e os e2e, que exercitam a aplicação inteira e não pertencem a um arquivo só.

Testes de integração com Testcontainers precisam do Docker rodando.

## Helpers e factories

- `@test/helpers/either`: `expectRight(either)` e `expectLeft(either)` garantem o lado e devolvem o valor já tipado. Prefira-os a `unwrapEither` + cast.
- `@test/helpers/value-objects`: atalhos para VOs válidos (`money(4990)`, `quantity(2)`, `sku("CAM-001")`, `productName(...)`, `personName(...)`, `categoryName(...)`, `slug(...)`, `email(...)`, `phone(...)`, `stockLevel(...)`).
- `@test/helpers/make-test-app`: `makeTestApp({ repositories?, carts?, clock? })` monta o app de verdade (`buildApp` + `createHttpDependencies`: plugins, error handler, rotas e casos de uso) com config de teste, log desligado, repositórios em memória (os não passados nascem vazios) e `FakeTokenGenerator`. Sem Postgres/Redis/RabbitMQ. Para testar plugins e rotas com `app.inject` (ex.: `presentation/routes/category.int.spec.ts`); rotas extras do teste entram antes do primeiro `inject`.
- `@test/helpers/postgres`: `startTestDatabase()` sobe um Postgres 17 no Testcontainers e aplica as migrations de `contracts/db/migrations` (só o bloco "create above" do tern). Devolve `{ db, truncate, stop }`: `startTestDatabase` no `beforeAll`, `truncate` no `beforeEach` e `stop` no `afterAll`. As colunas `id` são `uuid`: passe ids em formato UUID para as factories (`"00000000-0000-4000-8000-000000000001"`), não os padrões `"user-1"`.
- `@test/factories/make-*.ts`: uma factory por entidade (`makeProduct`, `makeUser`, `makeCategory`, `makeOrder`, `makeOrderItem`, `makeOrderLines`, `makeStockItem`, `makeCart`, `makeCartLines`, `makeRefreshToken`).
  - Assinatura: `makeX(override?: Partial<Props>, id?)`. Os padrões são válidos; sobrescreva só o que o teste precisa.
  - Montam via `restore`: servem para qualquer estado (pedido já `shipped`, estoque com reservas) e nascem sem eventos pendentes.
  - Para testar a criação em si, chame `create`/`place` direto, não a factory.
  - Ao criar uma entidade nova no domínio, crie a factory dela junto.
- `@test/repositories/*`: repositórios em memória (`InMemoryProductRepository`, `InMemoryOrderRepository`, `InMemoryCartRepository`, `InMemoryCategoryRepository`, `InMemoryUserRepository`, `InMemoryRefreshTokenRepository`, `InMemoryStockRepository`, `InMemoryOutboxRepository`, `InMemoryInboxRepository`, `InMemoryIdempotencyRepository`, `InMemoryStockMovementReader`, `InMemoryStockOverviewReader`, `InMemoryOrderStatusHistoryReader`). Imitam o adaptador Drizzle: guardam e devolvem **cópias** (alterar a entidade sem chamar `update` não muda o "banco") e reproduzem as uniques do banco (slug, e-mail, SKU, a PK da idempotency key) e a `version` do pedido e do estoque com o mesmo `left` do repositório real.
  - Lock pessimista: o `InMemoryStockRepository` não trava nada (não há concorrência em memória), mas registra em `locks` os produtos pedidos com `findBy...ForUpdate`; o teste do caso de uso confere que travou antes de alterar. A fila de verdade (uma transação esperando a outra) é testada no Postgres (`drizzle-stock.repository.int.spec.ts`, `place-order.use-case.int.spec.ts`).
  - Conflito de `version` no estoque: estenda o repositório e faça o `update` devolver `StockVersionConflictError` (ex.: `ConflictingStockRepository` em `place-order.use-case.spec.ts`). Em operações de vários saldos, faça falhar só um `update` do meio para conferir o tudo ou nada: o que já tinha sido gravado é desfeito pelo rollback (ex.: `ConflictOnSecondUpdateRepository` em `restock-products.use-case.spec.ts`).
  - `InMemoryStockMovementReader(stock)` lê os movimentos gravados pelo `InMemoryStockRepository` (`id` = posição de gravação + 1). O `makeTestApp` liga os dois.
  - `InMemoryStockOverviewReader(stock, products)` junta os saldos com os produtos em memória, como o `LEFT JOIN` (sem produto → `product: null`). O `makeTestApp` liga os três.
  - Joins das listagens: o `InMemoryProductRepository(produtos, categories)` traz a categoria no `find` só se receber o repositório de categorias, e o `InMemoryOrderRepository(pedidos, users)` traz o cliente só se receber o de usuários (sem eles, `category`/`user` = `null`). O `makeTestApp` liga os pedidos aos usuários.
  - `inStock` (sempre) e `stock` (com `withStock`) da listagem de produtos: o `InMemoryProductRepository` lê os saldos do estoque ligado por `useStock(stock)` (fora do construtor porque o `InMemoryStockRepository` já recebe o de produtos); sem ele, ou sem o saldo do produto, `inStock: false` e `stock: null`, como o `LEFT JOIN` sem linha. Sem `withStock`, os itens não têm `stock`: confira com `"stock" in item` (o tipo `ProductListItem` já não deixa ler). O 401 do `loadStock=true` sem token admin é testado na rota (`product.int.spec.ts`). O `makeTestApp` liga os dois. Nos testes de caso de uso: `new LoadProducts(new InMemoryProductRepository(produtos).useStock(estoque))`. O que só o Postgres faz (o `coalesce` sem linha, o `LEFT JOIN` junto com a busca e a paginação) é testado em `drizzle-product.repository.int.spec.ts`.
  - Número do pedido: o `InMemoryOrderRepository` numera como a identity (`1, 2, 3...` na ordem de gravação, os do construtor primeiro; um rollback não devolve o número). `numberOf(orderId)` lê o número dado.
  - Busca textual (`search`): os repositórios em memória usam `matchesSearch` (`test/repositories/search.ts`), uma aproximação do Postgres (prefixos, todas as palavras no mesmo campo, sem radical nem stopwords). O que só o Postgres faz (radical, stopwords, SKU com hífen) é testado nos `*.int.spec.ts` do Drizzle.
  - Histórico de status: o `InMemoryOrderRepository` grava em `history` o que `pullStatusChanges()` devolve no `create`/`update` (e desfaz no rollback), e o `InMemoryOrderStatusHistoryReader(orders)` lê de lá (`id` = posição + 1, ordem `occurredAt ASC, id ASC`). Pedidos montados pela factory (`restore`) nascem sem histórico. O `makeTestApp` liga os dois.
- `@test/fakes/*`: as demais portas em memória, para testar casos de uso sem infraestrutura (`InMemoryUnitOfWork`, `InMemoryBestSellersRanking`, `FakeEventPublisher`, `FakeHasher` (`hash("x")` → `"hashed:x"`), `FakeRefreshTokenGenerator` (`"refresh-1"`, hash `"hash:<token>"`), `FakeTokenGenerator`, `FixedClock`, `SequentialIdGenerator` (`"id-1"`, `"id-2"`...), `SpyLogger`, `SpyOrderMetrics` (guarda as chamadas da porta `OrderMetrics` em `changes`; os casos de uso sem ela usam `noOrderMetrics`), `InMemoryJobLock` (sempre consegue, menos os jobs em `heldElsewhere`; registra `attempts`), `ReplySpy` (reply mínimo para testar controllers sem subir o Fastify: `statusCode`, `body`, `headers`, `cookies`)). A `InMemoryUnitOfWork` desfaz num rollback só os fakes que implementam `Rollbackable` (inbox, outbox, idempotency keys, pedidos e estoque). Adaptadores reais (Redis, Postgres) são testados no `*.int.spec.ts` ao lado deles, com Testcontainers.

## Como escrever

- Para cada regra, teste o sucesso, o limite exato (ex.: reservar todo o disponível, vender a última unidade) e a falha.
- Na falha, confira também que **nada mudou**: estado e eventos (`pullEvents()` / `pullMovements()` vazios).
- Use `it.each` para tabelas de casos (valores válidos/inválidos, transições de status).
- Erros: confira a classe (`toBeInstanceOf`) e os campos relevantes (`toMatchObject({ field, code })`).
- Datas fixas (`new Date("2026-01-01T10:00:00Z")`), nunca `new Date()` sem argumento.
- Não teste um caso que o tipo já impede. Um teste que falha documentando um bug não entra: corrija o bug ou registre a pendência.
