# Domínio (`src/domain` e `src/core`)

Convenções para modelar o domínio. Siga-as ao criar ou alterar value objects, entidades, agregados, domain services, eventos, erros e repositórios. Na dúvida, copie o padrão de um arquivo existente citado aqui.

## Estrutura

```
src/core/                      # shared kernel: não importa nada do projeto
├── value-object.ts            # ValueObject<Props>: props congeladas, equals por valor
├── entity.ts                  # Entity<Props>: constructor(id, props), equals por id
├── aggregate-root.ts          # AggregateRoot<Props>: addEvent / pullEvents
├── domain-event.ts            # DomainEvent + BaseDomainEvent (eventId; occurredAt vem de fora)
├── error.ts                   # DomainError (code + kind)
└── either.ts                  # Either, left, right, unwrapEither, map, combine

src/domain/
├── value-objects/  *.vo.ts           # Money, Quantity, StockLevel, Sku, Slug, Email, Phone, CardLast4,
│                                     # ProductName, PersonName, CategoryName, Password, ImageUrl, OrderLines, CartLine, CartLines
├── entities/       *.entity.ts       # Order, OrderItem, Product, StockItem, User, Category, Cart, RefreshToken
├── enums/          *.enums.ts        # status e tipos + máquina de estados (TRANSITIONS, canTransition)
├── errors/         *.errors.ts       # erros de domínio por assunto (order, stock, product, cart, category, ...)
├── events/         *.events.ts       # eventos de domínio por agregado
├── services/       *.service.ts      # domain services: OrderPricing, StockAllocation, CategoryHierarchy
└── repositories/   *.repository.ts   # portas (interfaces) de persistência
```

Código em inglês; mensagens de erro e comentários em português. Como testar está em [`TESTING.md`](./TESTING.md).

## `Either` ou `throw`: a regra central

O critério é **quem pode causar a falha**.

| Situação | Mecanismo | Exemplos |
| --- | --- | --- |
| A falha vem de fora (entrada do usuário, outro sistema) | `Either` (`left` = erro, `right` = sucesso) | `Email.create("x")`, `Quantity.of(0)` |
| A falha é regra de negócio que depende do estado atual | `Either` | `order.ship()` num pedido pendente, `stock.reserve()` sem saldo |
| A falha só acontece se o nosso código estiver errado | `throw new RangeError(...)` | `StockLevel.minus` sem checar `covers` antes, estouro de `Money.add` |

- Um `throw` não vira 4xx: cai no handler genérico do Fastify, é logado e responde 500. É o comportamento certo para bug.
- Para trocar um `Either` por `throw` com segurança, primeiro torne o caso impossível validando melhor na fronteira (ex.: `Quantity.MAX` garante que `Money.multiply` não estoura).
- Nunca ignore um `Either` retornado: confira `isLeft()` e repasse (`if (r.isLeft()) return r`). Um `left` ignorado deixa a operação continuar com dados inválidos.
- Para montar vários value objects de uma vez (caso de uso), use `combine({ ... })` em vez de um `if` por campo.

## Value objects

Modelo: `value-objects/money.vo.ts`, `stock-level.vo.ts`, `product-name.vo.ts`.

1. Estende `ValueObject<Props>`. Construtor **`private`**: só as fábricas estáticas criam instâncias.
2. **Fábrica de entrada** (`of`, `create` ou `fromCents`): valida e normaliza (trim, lowercase, só dígitos...) e retorna `Either<InvalidValueError, VO>`. Um VO nunca existe inválido.
3. **`restore(value)`**: reconstrói a partir do banco sem validar nem normalizar. Só o mapper de persistência e os testes usam. Exceção: `Password` (texto puro a caminho do `Hasher`) nunca é gravado, então não tem `restore`, e `toString`/`toJSON` devolvem `[REDACTED]`.
4. Imutável: operações retornam um novo VO (`money.add(other)`), nunca alteram `this.props`.
5. Operações que não têm como falhar, dadas as garantias dos tipos, retornam o VO direto e lançam `RangeError` no caso impossível (helper privado `unsafe`). Operações cuja falha é regra de negócio continuam retornando `Either` (ex.: `Money.subtract`, `Quantity.add` acima de `MAX`).
6. Um tipo por conceito, mesmo que a regra seja igual: `ProductName` e `PersonName` estendem `NonEmptyText`, mas não são intercambiáveis nem iguais por `equals`. O `field` do erro é o nome da classe (`"ProductName"`).
7. Separe "quantidade pedida" de "saldo": `Quantity` é inteiro > 0 (limitado por `Quantity.MAX`); `StockLevel` é inteiro ≥ 0. Não use um VO para algo que ele não representa.
8. Dinheiro é sempre `Money` em centavos inteiros. Campos do tipo `Money` não levam sufixo `Cents` (`price`, `unitPrice`); o sufixo só aparece em números crus (`totalCents` no payload de evento).
9. Regras sobre um **conjunto** de itens viram uma coleção com a mesma forma de um VO (ex.: `OrderLines`: não vazia e sem produto repetido; também calcula o `total`). Coleções mutáveis no uso (ex.: `CartLines`) continuam imutáveis: `add`/`remove` devolvem uma nova coleção e a entidade troca a prop.
10. Não há variações de produto (tamanho, cor): um `Product` é o item vendido, identificado por `productId` e `Sku`.

## Entidades e agregados

Modelo: `entities/order.entity.ts`, `stock-item.entity.ts`, `order-item.entity.ts`.

1. Estende `Entity<Props>` (entidade interna, ex.: `OrderItem`) ou `AggregateRoot<Props>` (raiz, ex.: `Order`). Construtor `private` com a assinatura `(id: string, props)` e `super(id, props)`.
2. **`create` / `place` nunca retornam `Either`.** Todas as validações de entrada já foram feitas pelos tipos dos parâmetros (VOs e coleções). Se uma criação precisa validar um `string` ou `number` cru, crie um VO para ele ("parse, don't validate").
3. **`restore(id, props)`**: reconstrói a partir do banco, sem validar e sem registrar eventos.
4. **Métodos de comportamento** têm nome de negócio (`markPaid`, `reserve`, `writeOff`) e retornam `Either<Erro, void>` quando dependem do estado atual. Valide **tudo antes de alterar qualquer coisa**: numa falha, nem props nem eventos podem mudar.
5. Extraia verificações repetidas para métodos privados que retornam `Either` (`ensureAvailable`, `ensureReserved`, `transitionTo`).
6. **Valores derivados são calculados, não guardados**: `OrderItem.subtotal` e `Order.total` são getters. Assim nunca divergem dos dados de origem, nem num `restore`.
7. Exponha **getters** para tudo que o mapper de persistência precisa gravar (datas, referências, `version`). A entidade não conhece o formato da tabela: nada de `toSnapshot`/`toPersistence` no domínio.
8. `version` é do repositório (ele lê, confere e incrementa no `update`), não da regra de negócio. Pedido: lock otimista. Estoque: lock pessimista (`findBy...ForUpdate`), com a `version` como rede de segurança. A escolha está em **Concorrência** no [`ARCHITECTURE.md`](./ARCHITECTURE.md).
9. Datas vêm de fora (`now: Date` como parâmetro), nunca `new Date()` dentro da entidade, para os testes serem determinísticos.

## Máquina de estados

Modelo: `enums/order.enums.ts`.

- A tabela `TRANSITIONS: Record<Status, readonly Status[]>` é a única fonte da verdade; estados terminais têm lista vazia.
- A entidade consulta `canTransition(from, to)`, nunca a tabela direto, e retorna `left(new InvalidOrderTransitionError(from, to))` quando não pode.
- Cada transição grava a data correspondente (`paidAt`, `failedAt`, `shippedAt`, `deliveredAt`, `deliveryFailedAt`, `refundedAt`) e registra um evento.
- Pedido: `PENDING → PAID → SHIPPED → DELIVERED`; `PENDING → PAYMENT_FAILED`; `SHIPPED → DELIVERY_FAILED → REFUNDED` (compensação da saga: estorno). Terminais: `PAYMENT_FAILED`, `DELIVERED`, `REFUNDED`.
- Os valores dos enums (`OrderStatusEnum`, `StockMovementEnum`, `UserRoleEnum`) são os mesmos dos `ENUM` do Postgres em `contracts/db/migrations`, em MAIÚSCULAS. Mudou um, mude o outro (e uma migration nova).
- `failureReason` guarda o motivo da falha de pagamento ou de entrega: os dois caminhos são exclusivos.

## Eventos de domínio

Modelo: `events/order.events.ts`.

- Estende `BaseDomainEvent` (preenche `eventId`). Nome no passado (`OrderPaid`).
- Construtor `(aggregateId, occurredAt, payload)`. O `occurredAt` é o mesmo `now` que o método do agregado recebeu: nunca `new Date()` dentro do evento.
- `readonly name = "order.paid"` declarado à mão: é a routing key e vai para o outbox, então precisa ser estável (nunca `constructor.name`).
- Dados em `readonly payload: { ... }`, só primitivos serializáveis e tudo `readonly`. O outbox grava `event.payload` como jsonb.
- Datas no payload são `string` ISO 8601 (`now.toISOString()`), não `Date`: o tipo reflete o que o consumer recebe depois do JSON.
- O payload leva o que os consumers precisam para agir sem consultar a api. Quem precisar de mais dados (ex.: o notifications, para o e-mail do usuário) chama a api com o `aggregateId`.
- Se o construtor da base é `protected`, a subclasse declara `public constructor(...)` explicitamente.
- Só o agregado registra eventos (`this.addEvent(...)`, que é `protected`), dentro dos métodos de comportamento, depois de alterar o estado. `restore` não registra eventos.

## Domain services

Modelo: `services/stock-allocation.service.ts`, `order-pricing.service.ts`, `category-hierarchy.service.ts`.

Uma regra de negócio vira domain service quando **envolve mais de um agregado** (ou vários do mesmo tipo) e não cabe naturalmente em nenhum deles. Se a regra cabe num agregado, ela fica no agregado. Se é só orquestração (carregar, chamar, salvar, transação), fica no caso de uso.

| Serviço | Regra | Agregados |
| --- | --- | --- |
| `OrderPricingService.price` | Linhas do carrinho viram `OrderLines` com snapshot de preço, nome e SKU; produto inexistente ou inativo é rejeitado | `Cart`, `Product`, `Order` |
| `StockAllocationService.reserve` / `release` / `commit` | Reserva, libera (compensação) e confirma o estoque de um pedido inteiro, tudo ou nada | `Order`, N × `StockItem` |
| `CategoryHierarchyService.move` | Mover uma categoria sem criar ciclo na árvore | `Category` + ancestrais do novo pai |

1. Ficam em `domain/services/*.service.ts`. Classe sem estado; o caso de uso recebe a instância pelo `composition-root`.
2. **Puros: não recebem repositórios nem portas técnicas.** O caso de uso carrega os agregados (e dados como os ancestrais de uma categoria) e passa para o serviço. Geração de id entra como função (`newItemId: () => string`).
3. Mesmas regras dos métodos de comportamento: falha de negócio retorna `Either`, datas vêm de fora (`now`), e **tudo é validado antes de alterar qualquer agregado**. Numa falha, nenhum agregado recebido muda.
4. Depois de validar, o serviço chama os métodos do próprio agregado (`stock.reserve`, `category.moveTo`), que continuam donos das próprias invariantes. Um `left` nessa fase seria bug (validação divergente) e vira `throw RangeError`.
5. Quem grava o resultado é o caso de uso (`create`/`update` dos agregados alterados, na mesma `UnitOfWork`).
6. Não são domain services: hash de senha, JWT, cache (portas em `application/ports`); unicidade de `slug`/`email` (caso de uso + índice unique); revogar a família de refresh tokens no reuso (caso de uso, via repositório).

## Erros

Modelo: `errors/order.errors.ts`, `errors/shared.errors.ts`.

- Estendem `DomainError` com `readonly code` (snake_case, estável, vai para a resposta HTTP) e `readonly kind`.
- O `kind` define o status HTTP no `error-handler`: `validation` e `invariant` → 422, `conflict` → 409, `not_found` → 404, `unauthorized` → 401.
- Valor de entrada inválido usa `InvalidValueError(field, reason)`; o `field` é devolvido na resposta.
- Erros de domínio são retornados via `left`, não lançados.

## Repositórios (portas)

Modelo: `repositories/order.repository.ts`.

- Interface em `domain/repositories`; a implementação (Drizzle) e o mapper entidade ↔ tabela ficam em `infrastructure`.
- **Sempre `create` e `update` separados**, nunca `save`. O caso de uso sabe se a entidade é nova; o repositório não adivinha.
- `update` respeita a `version` e falha se ela mudou (lock otimista do pedido; no estoque, que é travado com `FOR UPDATE` antes, só falha numa escrita sem lock).
- Agregado com lock pessimista (estoque) tem buscas `...ForUpdate` (`SELECT ... FOR UPDATE`), válidas só dentro de uma `UnitOfWork`; as de vários itens travam em ordem de id.
- Agregados com dados extras para gravar na mesma transação (ex.: `StockItem.pullMovements()`) são tratados dentro de `create`/`update`.
- Buscas retornam a entidade montada com `restore`, ou `null` quando não existe.
- Listagens que trazem dados de outro agregado para a tela (o `find` de produtos com a categoria, o de pedidos com o cliente e o número) devolvem um item de leitura (`ProductListItem`, `OrderListItem`): a entidade mais um resumo só de leitura do outro lado do `LEFT JOIN` (`ProductCategorySummary`, `OrderCustomerSummary`), declarado na porta. O resumo não é o agregado: não tem comportamento nem é gravado.
- Listagens que crescem sem limite (`find` de produtos, pedidos e usuários) são paginadas por cursor: recebem `CursorPageRequest<Chave>` (`after?`, `pageSize`) e devolvem `CursorPage<T, Chave>` (`items`, `nextCursor`), com a chave de ordenação declarada na porta (ex.: `ProductCursor`) e sempre terminando no `id`. Nos repositórios em memória, `paginateAfter(listaOrdenada, page, keyOf, compare)`.
