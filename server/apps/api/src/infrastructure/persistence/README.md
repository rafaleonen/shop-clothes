# Persistência (Postgres + Drizzle)

Adaptadores das portas de repositório (`src/domain/repositories`) e da `UnitOfWork` (`src/application/ports/unit-of-work.ts`). Leia junto com o [`DOMAIN.md`](../../../docs/DOMAIN.md) (seção Repositórios) e o [`TESTING.md`](../../../docs/TESTING.md).

```
persistence/
├── drizzle/                    # GERADO pelo drizzle-kit pull: não edite à mão
│   ├── schema.ts               #   tabelas, enums, FKs, uniques, checks
│   ├── relations.ts
│   └── custom-types.ts         # à mão: tsvector (o pull não reconhece)
├── client.ts                   # createDatabase(url) → { db, ping, close } + tipos Database / Transaction / DB
├── columns.ts                  # colunas de leitura sem os vetores de busca (productColumns, ...)
├── drizzle-unit-of-work.ts     # UnitOfWork com db.transaction (commit no right, rollback no left)
├── helpers/
│   ├── constraint-violation.ts # SQLSTATE 23505 / 23503 → nome da constraint
│   └── full-text-search.ts     # tsquery de prefixos, `@@`, número do pedido
├── mappers/                    # linha ↔ entidade, um por agregado
│   └── *.mapper.ts
└── repositories/
    ├── index.ts                # createRepositories(db): todos os repositórios no mesmo db/transação
    └── drizzle-*.repository.ts # um por agregado, implementa a porta do domínio
```

## 1. De onde vem o schema

O banco é a fonte da verdade; o Drizzle só **lê** o que as migrations criaram.

```
contracts/db/migrations/*.sql ──tern──▶ Postgres ──drizzle-kit pull──▶ drizzle/schema.ts
```

1. Crie ou altere a migration em `contracts/db/migrations` (SQL puro, formato do tern). O schema é dono do banco, não do código.
2. Aplique: `docker compose -p ecommerce -f infra/compose.base.yml up -d migrate`.
3. Regenere: `pnpm db:pull` (config em `drizzle.config.ts`; ignora a tabela `schema_version` do tern).
4. Apague o `.sql` e a pasta `meta/` que o `pull` cria em `drizzle/`: as migrations são do tern.
5. Corrija à mão o que o `drizzle-kit` gera errado (o type-check e o prettier apontam):
   - `tsvector` vira `unknown("...")` com um `// TODO`: troque por `tsvector("...")`, importado de `./custom-types` (o `customType` do projeto), e apague o TODO.
   - `text().default(')`: o default de string vazia sai quebrado; volte para `default("")`.
   - `maxValue: 9223372036854775807` nas identities perde precisão em JS: use `100_000` nas de `id` (como estava) e `Number.MAX_SAFE_INTEGER` em `orders.number`. É só metadado do Drizzle: quem define a sequence é a migration.
   - Rode o prettier no arquivo (`prettier --ignore-path /dev/null --write`): o `pull` não formata.
6. Faça commit do `schema.ts`/`relations.ts` e ajuste os mappers: o type-check aponta o que mudou.

Dica: para não aplicar a migration no banco de dev só para o `pull`, suba um Postgres descartável (`docker run -p 55432:5432 postgres:17`), aplique os blocos "create above" das migrations e rode `drizzle-kit pull` com uma cópia do `drizzle.config.ts` apontando para a porta 55432.

**Colunas de busca (`tsvector`, migration 0011).** São geradas pelo banco: nunca entram num `INSERT`/`UPDATE` (o `$inferInsert` já as exclui) e não saem nos `SELECT` dos repositórios, que usam `productColumns` / `categoryColumns` / `userColumns` (`columns.ts`) no lugar do `select()` sem argumentos. Os mappers omitem essas colunas do tipo da linha (`Omit<typeof products.$inferSelect, "nameSearch" | "skuSearch">`). A consulta usa `matchesTsQuery` e `prefixTsQuery` (`helpers/full-text-search.ts`); detalhes em **Busca textual** no [`docs/ARCHITECTURE.md`](../../../docs/ARCHITECTURE.md).

**Nunca** rode `drizzle-kit generate`, `migrate` ou `push`.

Detalhes do arquivo gerado que os mappers precisam respeitar:

| Coluna | Tipo no TS | No mapper |
| --- | --- | --- |
| `timestamptz` | `string` (`mode: "string"`) | `new Date(row.x)` na leitura, `date.toISOString()` na escrita. **Nunca** `toString`/`toTimeString`. |
| `bigint` (centavos) | `number` (`mode: "number"`) | `Money.restore(row.priceCents)` / `money.cents` |
| `ENUM` do Postgres | união de literais (`"CUSTOMER" \| "ADMIN"`) | `Record<Row["role"], UserRole>` (sem cast: o type-check falha se a migration ganhar um valor novo) |
| coluna nula | `T \| null` | mantenha `null` (não `undefined`): `row.phone === null ? null : Phone.restore(row.phone)` |

## 2. Conexão (`client.ts`)

- `createDatabase({ url })` cria o `Pool` do **`pg`** (node-postgres) e o `db` do Drizzle (`drizzle-orm/node-postgres`). Não existe instância global: quem chama é o `composition-root` (uma vez por processo) ou um teste de integração (uma por container).
- Por que `pg` e não postgres.js: o `pg` tem instrumentação oficial do OpenTelemetry (span por query, métricas do pool). Ver o [README da telemetria](../telemetry/README.md).
- `ping()` faz `SELECT 1` no boot (o pool só conecta na primeira query); `close()` espera as queries em andamento e fecha o pool.
- SQL cru (``db.execute(sql`...`)``) devolve o `QueryResult` do `pg`: as linhas estão em `.rows` (`const { rows } = await db.execute<{ id: string }>(...)`).
- Tipos: `Database` (o `db`), `Transaction` (o `tx` do `db.transaction`) e **`DB = Database | Transaction`**, que é o que os repositórios recebem. É isso que permite o mesmo repositório rodar fora ou dentro da `UnitOfWork`.

## 3. Mapper (`mappers/<agregado>.mapper.ts`)

Converte entre a linha da tabela e a entidade. A entidade não conhece o banco (nada de `toPersistence` no domínio); o mapper não tem regra de negócio.

```ts
type ProductRow = typeof products.$inferSelect;   // o que o SELECT devolve
type NewProductRow = typeof products.$inferInsert; // o que o INSERT aceita

export const ProductMapper = {
  toDomain(row: ProductRow): Product {
    return Product.restore(row.id, {
      sku: Sku.restore(row.sku),            // VO.restore: sem validar (o banco já tem CHECK)
      price: Money.restore(row.priceCents),
      createdAt: new Date(row.createdAt),
      // ...
    });
  },
  toPersistence(product: Product): NewProductRow {
    return {
      id: product.id,
      sku: product.sku.value,               // getters da entidade
      priceCents: product.price.cents,
      createdAt: product.createdAt.toISOString(),
      // ...
    };
  },
};
```

Regras:

- **`toDomain` usa só `restore`**: `Entidade.restore` e `VO.restore`. Nunca `create`/`of` (validariam de novo e registrariam eventos).
- **`toPersistence` usa só getters.** Se falta um getter (ex.: `phone`, `createdAt`), adicione-o na entidade; não acesse `props`.
- **Valores derivados não são lidos de volta.** `orders.total_cents` é gravado para relatórios, mas o `Order.total` é calculado dos itens.
- Agregado com entidades internas: o `toDomain` recebe as linhas filhas (`OrderMapper.toDomain(row, itemRows)`) e há um `toPersistenceItems(order)` para a tabela filha.
- Tipe as props (`const props: ProductProps = { ... }`): campo esquecido vira erro de compilação.

## 4. Repositório (`repositories/drizzle-<agregado>.repository.ts`)

```ts
export class DrizzleProductRepository implements ProductRepository {
  constructor(private readonly db: DB) {} // DB: db normal ou transação
}
```

### Leitura

- Uma linha: `select().from(t).where(eq(t.id, id)).limit(1)` e `row ? Mapper.toDomain(row) : null`.
- Busca por campo de VO recebe o **VO**, não `string` (`findByEmail(email: Email)`, `findBySku(sku: Sku)`): o valor já vem normalizado igual ao gravado.
- Lista por ids: devolva `[]` sem ir ao banco se a lista for vazia; tire duplicados (`[...new Set(ids)]`); sem ordem garantida (documente na porta).
- Listas para a tela: `orderBy` explícito (ordem estável).
- Agregado com filhos: busque a raiz e depois os filhos (`findById` do pedido).

### Escrita

- **`create` e `update` separados**, nunca `save` (o caso de uso sabe se é novo).
- **`update` sempre com `WHERE id`.** Tire do `SET` o que não muda depois de criado:

  ```ts
  const { id, createdAt: _createdAt, ...changes } = Mapper.toPersistence(entity);
  await this.db.update(t).set(changes).where(eq(t.id, id));
  ```

- **Lock otimista** (agregado com `version`, ex.: `Order`): `SET version = version + 1 WHERE id = ? AND version = ?` com `.returning()`. Zero linhas → `left(new OrderVersionConflictError(...))`.
- **Lock pessimista** (estoque): `findBy...ForUpdate` com `.for("update")`, chamado pelo caso de uso dentro da `UnitOfWork`; vários itens com `.orderBy(asc(id)).for("update")`, para todas as transações travarem na mesma ordem. O `update` continua conferindo a `version` (rede de segurança). Por que cada agregado usa um: **Concorrência** no [`docs/ARCHITECTURE.md`](../../../docs/ARCHITECTURE.md).
- **Raiz + filhos no `create`**: dentro de `this.db.transaction(...)`. Se `this.db` já for uma transação (UnitOfWork), o Drizzle abre um savepoint.
- Os repositórios **não** gravam eventos de domínio; eles continuam em `entity.pullEvents()` para o caso de uso gravar no outbox, na mesma `UnitOfWork`.

### Constraints viram erro de domínio

O caso de uso confere antes (`findBySlug`, categoria existe...), mas duas requisições concorrentes passam pela checagem. Quem decide é o banco; o repositório traduz a violação em `left`:

```ts
private async write(product: Product, query: () => Promise<void>) {
  try {
    await query();
    return right(undefined);
  } catch (error) {
    if (getUniqueViolationConstraint(error) === "products_sku_key")
      return left(new SkuAlreadyInUseError(product.sku.value));
    if (getForeignKeyViolationConstraint(error) === "products_category_id_fkey")
      return left(new CategoryNotFoundError(product.categoryId));
    throw error; // qualquer outra coisa é bug ou infraestrutura → 500
  }
}
```

- Compare pelo **nome da constraint** (está na migration), em uma constante no topo do arquivo, nunca só pelo SQLSTATE: um 23505 de outra constraint não é "SKU em uso".
- O helper segue o `cause` do `DrizzleQueryError` e lê `code`/`constraint` do `DatabaseError` do `pg`.
- A porta declara o `Either` (`Promise<Either<ProductWriteError, void>>`) e documenta cada `left`.
- Dentro de uma transação, uma violação **aborta a transação** no Postgres: não dá para continuar fazendo queries. Por isso o caso de uso deve devolver o `left` logo, e a `UnitOfWork` faz rollback.

| Agregado | Constraint | Erro |
| --- | --- | --- |
| Category | `categories_slug_key` (23505) | `SlugAlreadyInUseError` |
| Product | `products_sku_key` (23505) | `SkuAlreadyInUseError` |
| Product | `products_category_id_fkey` (23503) | `CategoryNotFoundError` |
| User | `users_email_key` (23505) | `EmailAlreadyInUseError` |
| Order | `version` diferente (sem constraint) | `OrderVersionConflictError` |
| Stock | `stock_product_id_fkey` (23503) | `ProductNotFoundError` |
| Stock | `stock_movements_order_product_type_key` (23505) | `StockMovementAlreadyRecordedError` |
| Stock | `version` diferente (sem constraint) | `StockVersionConflictError` |

## 5. UnitOfWork

Porta em `application/ports/unit-of-work.ts`; adaptador em `drizzle-unit-of-work.ts`. Use quando um caso de uso grava **mais de um agregado** (ou agregado + outbox) e tudo precisa valer junto.

```ts
const result = await this.uow.run(async ({ orders, products }) => {
  const created = await products.create(product);
  if (created.isLeft()) return created;   // left  → ROLLBACK, devolve o mesmo left
  await orders.create(order);
  return right(order.id);                 // right → COMMIT
});                                       // exceção → ROLLBACK e a exceção sobe
```

- Use **só os repositórios do callback**: eles estão ligados ao `tx`. Os do `container.repositories` rodam fora da transação.
- O callback **precisa** devolver `Either`. Um `left` desfaz tudo; por isso o `DrizzleUnitOfWork` converte o `left` numa exceção interna (o Drizzle só faz rollback quando o callback lança) e devolve o `left` para quem chamou.
- Não faça I/O externo (HTTP, RabbitMQ, Redis) dentro do `run`: a transação fica aberta esperando, e o efeito externo não é desfeito num rollback. Para eventos, grave no outbox dentro do `run`; o relay publica depois.
- Escrita de um agregado só não precisa de `UnitOfWork`: use `container.repositories`.

### Outbox e inbox

Não são agregados: as portas ficam em `application/ports` (`outbox.ts`, `inbox.ts`), mas estão em `Repositories` para rodar na mesma transação.

- **Outbox:** `outbox.add("order", order.pullEvents())` no mesmo `run` do `create`/`update` do agregado. `created_at` recebe o `occurredAt` do evento. `claimPending` usa `FOR UPDATE SKIP LOCKED` e só trava dentro de uma `UnitOfWork`; o relay é a exceção consciente à regra de não fazer I/O externo dentro do `run`.
- **Inbox:** `inbox.register({ messageId, consumer, processedAt })` no começo do `run` do consumer. `false` = duplicata (devolva um `right` e dê `ack`). `ON CONFLICT DO NOTHING` não aborta a transação; um `left` depois desfaz o registro, e a próxima entrega processa de novo.

## 6. Repositório em memória (`test/repositories/in-memory-<agregado>.repository.ts`)

Implementa a mesma porta para testar casos de uso sem banco. Precisa se comportar **como o Drizzle**, senão o teste passa e a produção quebra:

- **Guarda e devolve cópias** (`Entidade.restore` a partir dos getters), nunca a referência recebida. Assim, alterar a entidade sem chamar `update` não muda o "banco", e as cópias voltam sem eventos pendentes, como vindas do banco.
- **Reproduz as constraints** com o mesmo `left` do repositório real (slug, e-mail, SKU, `version`). FK: receba o fake do outro agregado (ex.: `new InMemoryProductRepository([], categories)`); sem ele, a FK não é conferida.
- **`update` como `UPDATE ... WHERE id`**: sem a linha, não faz nada; preserva o que o `SET` real não altera (`createdAt`, `placedAt`, itens do pedido).
- PK duplicada no `create` lança (é bug do teste ou do caso de uso).
- Expõe `items` (cópias) para asserções.

Para casos de uso com `UnitOfWork`, use `InMemoryUnitOfWork` (`test/fakes`): ela entrega os fakes e conta `commits`/`rollbacks`, mas num rollback **só desfaz as escritas dos fakes `Rollbackable`** (inbox e outbox, cujo comportamento num retry depende disso). Os demais não têm transação: confira o `left` devolvido e o `rollbacks`; o rollback de verdade é coberto pelo `DrizzleUnitOfWork`.

## 7. Checklist: agregado novo

1. **Migration** em `contracts/db/migrations` → aplicar → `pnpm db:pull`.
2. **Domínio**: entidade com getters para tudo o que vai ao banco e `restore`; VOs com `restore`; erros para as constraints (`kind: "conflict"` / `"not_found"`).
3. **Porta** em `domain/repositories/<agregado>.repository.ts`: `findById`, buscas necessárias, `create`/`update` com o `Either` das constraints.
4. **Mapper** em `mappers/`.
5. **Repositório** em `repositories/drizzle-<agregado>.repository.ts`, com a tradução das constraints.
6. **Registrar** em `Repositories` (`application/ports/unit-of-work.ts`) e em `createRepositories` (`repositories/index.ts`). O composition-root e a `UnitOfWork` passam a entregá-lo sozinhos.
7. **Fake** em `test/repositories/in-memory-<agregado>.repository.ts` e default em `InMemoryUnitOfWork`.
8. **Factory** `test/factories/make-<agregado>.ts`, se ainda não existir.
9. **Teste de integração** `drizzle-<agregado>.repository.int.spec.ts` ao lado do repositório (Testcontainers + migrations aplicadas).

## Pendências

- **Testes de integração dos repositórios** (Testcontainers com Postgres + migrations do tern, via `@test/helpers/postgres`): existem para todos os repositórios (category, user, refresh-token, product, order, stock, outbox, inbox e idempotency), para os readers `DrizzleStockMovementReader` e `DrizzleOrderStatusHistoryReader` e para o `PostgresJobLock`. Falta o rollback real da `DrizzleUnitOfWork`.
- **Casos de uso que gravam no outbox**: o relay (`PublishOutboxBatch` + `OutboxRelay`) já roda, mas nenhum caso de uso chama `outbox.add` ainda (checkout, transições do pedido).
