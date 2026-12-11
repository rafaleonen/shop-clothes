# Ecommerce multi-linguagem: contexto do projeto

Projeto de estudo, sem deploy. O objetivo é implementar o mesmo ecommerce em três stacks (Node, Python e Go), consolidar conceitos de cada linguagem e aprender observabilidade. Um único frontend (`web`) funciona com qualquer stack.

## Decisões gerais

- **Um único monorepo.** Contratos, schema do banco e testes e2e ficam num lugar só. Cada pasta de linguagem é independente, com seu gerenciador de pacotes; a raiz só orquestra.
- **Uma stack de pé por vez.** `make up-go`, `make up-node` ou `make up-python` sobem a infra compartilhada mais os serviços daquela linguagem.
- **Mesmo banco para todas.** Migrations em SQL puro em `contracts/db/migrations`, aplicadas por um container `migrate` (tern). Nenhuma stack altera o schema por conta própria.
  - Uma migration por assunto (`0001_create_users_table.sql`, `0004_create_ordering_tables.sql`...), no formato do tern: o bloco acima de `---- create above / drop below ----` aplica, o de baixo desfaz, em ordem inversa à criação (respeitando as FKs).
  - Status e tipos fechados são `ENUM` do Postgres em MAIÚSCULAS (`user_role`, `order_status`, `stock_movement_type`), com os mesmos valores dos enums do domínio. `CREATE TYPE` não aceita `IF NOT EXISTS`; o desfazer remove o tipo depois das tabelas que o usam.
  - Índices caem junto com a tabela: o bloco de desfazer não tem `DROP INDEX`.
  - Seed de desenvolvimento em `contracts/db/seed.sql` (SQL puro, idempotente): `docker compose -p ecommerce -f infra/compose.base.yml run --rm seed`. Senha de todos os usuários: `senha123`.
- **Contratos idênticos.** Todas as APIs sobem em `:8080`; o web só muda `VITE_API_URL`. Exchanges, filas e routing keys definidos em `contracts/events`.
- **OpenAPI gerado pelo código Node.** A api Node (Fastify + Zod + `@fastify/swagger`, UI Scalar em `/docs`) é a fonte: `pnpm openapi:export` grava `contracts/openapi.yaml`, de onde o web gera o cliente e que Python e Go passam a seguir. O `make check` falha se o arquivo exportado estiver desatualizado.
- **Autenticação com JWT.** Login com e-mail e senha (hash argon2) devolve um access token de vida curta (HS256, 30 min); um refresh token com rotação e detecção de reuso (`family_id`, só o hash é guardado) renova a sessão. O access token vai em `Authorization: Bearer`; o refresh token vai num cookie `HttpOnly` (`SameSite=Strict`, `Secure` fora de dev, `path` restrito à rota de refresh), fora do alcance do JavaScript do web. Usuários vêm do seed do banco.
- **Duas audiences: `store` (loja) e `admin` (painel).** O access token leva só `sub` (id do usuário) e `aud`, **sem `role`**. Cada rota exige uma audience (`makeAuthenticate(tokens, "store" | "admin")`): um token da loja não abre o painel e vice-versa, mesmo sendo do mesmo usuário. Assim a fronteira de autorização é o próprio token, sem consultar o banco a cada requisição.
  - Papéis continuam no banco: `CUSTOMER` e `ADMIN` (enum `user_role`; padrão `CUSTOMER`). O `role` só é lido **ao emitir** um token `admin` (login e refresh do painel): quem não é `ADMIN` não recebe essa audience. Qualquer usuário, inclusive admin, pode ter um token `store`.
  - Rebaixar alguém de `ADMIN` só tem efeito no próximo refresh do painel (o access token é curto e não é revogado). O seed cria o Carlos como `ADMIN`.
  - O refresh token guarda a audience (`refresh_tokens.audience`, ENUM `token_audience`: `STORE` | `ADMIN`; migration 0007). O refresh emite o access token dessa audience e recusa um cookie de outra. Um token `ADMIN` só renova se o usuário ainda for `ADMIN`: senão a família é revogada.
  - Rotas (iguais nas três stacks): `POST /sessions/{store|admin}` (login), `POST /sessions/signup` (cadastro de cliente + sessão da loja), `POST /sessions/{store|admin}/refresh`, `DELETE /sessions/{store|admin}` (logout, sempre 204). Um cookie por audience (`store_refresh_token`, `admin_refresh_token`), com `path` em `/sessions/{audience}`: o navegador só o envia para refresh e logout.
  - Reuso de refresh token (já rotacionado, ou dois refreshes concorrentes) revoga a família inteira. Logout revoga a família do cookie, não as sessões de outros dispositivos.
  - _(Substitui as decisões anteriores de `role` no token, de não ter admin e de usar um select de usuário com `X-User-Id`; `contracts/openapi.yaml` precisa dos endpoints de login, refresh e logout das duas audiences.)_

## Estrutura

```
shop-clothes/
├── contracts/
│   ├── openapi.yaml            # API HTTP consumida pelo web
│   ├── payment.openapi.yaml    # API do serviço de pagamento
│   ├── events/                 # JSON Schema / AsyncAPI dos eventos
│   └── db/migrations/          # SQL puro (0001_init.sql, ...) + seed de usuários
├── infra/
│   ├── compose.base.yaml       # postgres, redis, rabbitmq, mailpit, ntfy, otel-lgtm, migrate
│   ├── compose.go.yaml
│   ├── compose.node.yaml
│   └── compose.python.yaml
├── e2e/                        # testes HTTP (Hurl ou Bruno) válidos para as três stacks
├── load/                       # scripts k6
├── web/                        # Vite + TypeScript, cliente gerado do openapi.yaml
├── server-node/                # pnpm workspaces
│   ├── apps/{api,payment,delivery,notifications}   # api inclui o worker (src/main/worker)
│   │   └── api/src/{core,domain,application,infrastructure,presentation,main}
│   └── packages/{db,messaging,config,contracts}
├── server-python/              # uv workspaces
│   ├── apps/{api,payment,delivery,notifications}   # api inclui o worker
│   └── packages/common
├── server-go/                  # um único go.mod
│   ├── cmd/{api,worker,payment,delivery,notifications}/main.go
│   ├── internal/{db,messaging,orders,config}
│   └── sqlc.yaml
└── Makefile                    # up-go / up-node / up-python / e2e / check
```

Cada app tem seu próprio `AGENTS.md` (ex.: `server-node/apps/api/AGENTS.md`) com arquitetura, regras e comandos específicos; ele vale junto com este arquivo.

Os três compose usam os mesmos nomes de serviço (`api`, `worker`, `payment`, `delivery`...). Com o mesmo `-p shop-clothes`, o volume do Postgres é reaproveitado. Rodar `down --remove-orphans` antes de trocar de stack.

## Serviços

| Serviço       | Papel                                                                                                                                 |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| api           | Dona do Postgres. Catálogo, carrinho (Redis), checkout, pedidos, SSE de status                                                        |
| worker        | Mesma imagem da api, outro comando. Relay do outbox, retenção e os consumers: consome `order.created` e pede a cobrança ao payment via HTTP com idempotency key; consome `delivery.*` e aplica envio, entrega ou falha; no `order.delivery_failed`, pede o estorno; best-sellers e liberação de estoque |
| payment       | Simula gateway de pagamento, com taxa de falha e latência configuráveis. Assíncrono: aceita com 202 (`PENDING`) e avisa o resultado por webhook em `POST /webhooks/payments` da api (com retry), que aplica `PAID` / `PAYMENT_FAILED` / `REFUNDED` |
| delivery      | Consome `order.shipped` (o painel despachou) e, depois de 3 a 5 min (filas de espera com TTL + dead-letter exchange, uma por atraso), `delivery.delivered`. O simulador Node sempre entrega (não emite `delivery.failed`) |
| notifications | Escuta `order.*` e notifica por email (Mailpit) e push no celular (ntfy) através de uma interface `Notifier`                          |

## Bibliotecas por stack

|          | Node                    | Python                                    | Go                                        |
| -------- | ----------------------- | ----------------------------------------- | ----------------------------------------- |
| API      | Fastify + Drizzle + Zod | FastAPI + SQLAlchemy 2.0 async + Pydantic | Gin + sqlc + pgx/v5 (migrations com tern) |
| Payment  | Fastify                 | Flask                                     | chi                                       |
| RabbitMQ | amqplib                 | aio-pika                                  | amqp091-go                                |
| Config   | Zod no env              | pydantic-settings                         | caarlos0/env                              |
| Logs     | pino                    | structlog                                 | slog                                      |
| Auth     | JWT + argon2            | JWT + argon2                              | JWT + argon2                              |

### Agregados e tabelas

| Agregado     | Tabelas                    | Notas                                                                                                                                                                                                        |
| ------------ | -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Order        | `orders`, `order_items`, `order_status_history` | `OrderItem` é entidade interna. Itens guardam snapshot (`unit_price_cents`, `product_name`, `sku`). Pedido guarda `card_last_4`, `total_cents`, `payment_reference`, `refund_reference`, `failure_reason`, timestamps de transição e `version`, mais o `number` (bigint identity, único, atribuído pelo banco: o "pedido #123" para pessoas; a identidade continua sendo o uuid). Status (`order_status`): `PENDING`, `PAID`, `PAYMENT_FAILED`, `SHIPPED`, `DELIVERED`, `DELIVERY_FAILED`, `REFUNDED`. |
| Product      | `products`                 | `category_id` (obrigatório), `sku` único, preço atual em centavos, ativo/inativo. Sem estoque e sem variações (tamanho/cor).                                                                                                                           |
| Category     | `categories`               | `name`, `slug` único, `parent_id` (árvore; `null` = raiz).                                                                                                                                                   |
| Cart         | Redis `cart:{userId}`      | Um por usuário; linhas produto → quantidade, sem preço (copiado no checkout).                                                                                                                                |
| StockItem    | `stock`, `stock_movements` | `stock`: `on_hand`, `reserved`, `version`. Movimentos append-only (`RESERVE`, `RELEASE`, `COMMIT`, `ADJUST`) com `order_id`; unique `(order_id, product_id, type)` torna a compensação idempotente.          |
| User         | `users`                    | `email` único, `name`, `role` (`CUSTOMER` \| `ADMIN`), `password_hash`, `phone` (só dígitos; define o tópico do ntfy).                                                                                         |
| RefreshToken | `refresh_tokens`           | `token_hash`, `user_id`, `family_id`, `audience` (`STORE` \| `ADMIN`), `expires_at`, `revoked_at`. (`replaced_by` ainda não existe: a entidade não guarda quem substituiu o token.)                                                            |

**Cartão do pedido (`card_last_4`).** O web envia no checkout só os 4 últimos dígitos (VO `CardLast4`, exatamente 4 dígitos). Eles vão no pedido e no payload de `order.created`, para o worker pagar (inclusive nas novas tentativas) sem consultar o banco. O banco e o domínio validam só o formato; o significado de cada final é do simulador de pagamento:

| Final  | Comportamento do payment                |
| ------ | --------------------------------------- |
| `0001` | Aprovado                                |
| `0002` | Recusado (sem saldo)                    |
| `0003` | Gateway instável (aprova na 3ª tentativa) |
| `0004` | Gateway fora do ar                      |

**Histórico de status (`order_status_history`, migration 0004).** Uma linha por status por onde o pedido passou (`status`, `reason` nas falhas, `occurred_at` = hora do fato), gravada na mesma transação da mudança de status. É registro do agregado `Order`, não entidade: só cresce, como `stock_movements`. O cliente vê em `GET /orders/me/{id}/history` e o painel em `GET /orders/{id}/history` (ordem cronológica). Serve também para a métrica de tempo até a entrega. Carrinho no Redis; endereço, pagamento e entrega não são modelados (simulados por serviços).

### Tabelas técnicas (não são domínio)

- Busca textual (migration 0011): colunas `tsvector` geradas pelo banco, com índice GIN, em `products` (`name_search`, `sku_search`), `categories` (`name_search`) e `users` (`name_search`). Nenhuma stack grava nelas; as consultas usam `to_tsquery` com prefixos na mesma configuração da coluna (`portuguese` nos nomes, `simple` no SKU).

- `outbox_messages` (`id`, `aggregate_type`, `aggregate_id`, `type`, `payload jsonb`, `headers jsonb` com `traceparent`, `created_at`, `published_at`): gravada na mesma transação do agregado; um relay publica com `FOR UPDATE SKIP LOCKED` e confirm. Garantia at-least-once.
- `inbox_messages` (`message_id`, `consumer`, `processed_at`, PK composta): inserida com `ON CONFLICT DO NOTHING` na mesma transação do efeito de negócio; se não inseriu, é duplicata e só dá `ack`.
- `idempotency_keys` (`user_id`, `scope`, `key`, `request_fingerprint`, `resource_id`, `created_at`): `Idempotency-Key` das requisições HTTP, gravada na mesma transação do efeito.
- Retenção: uma rotina periódica apaga, em lotes, o outbox já publicado (7 dias), a inbox (7 dias) e as idempotency keys (24 h), uma réplica por vez (advisory lock).
- `delivery` não tem banco: o `message_id` dos fatos é determinístico (UUID v5 de pedido + fato), então uma reentrega republica o mesmo fato e a inbox da api descarta a cópia.
- `notification` não tem banco próprio: a idempotência fica no Redis, uma chave por canal e por mensagem (`notification:{email|push}:{messageId}`, TTL de 7 dias), marcada depois do envio. Como os eventos não trazem e-mail nem telefone, ele lê o dono do pedido no Postgres (`orders JOIN users`, só leitura; quem escreve continua sendo só a api). Filas `notification.email` e `notification.push`, uma por canal.

## Fluxo do pedido

1. A api grava o pedido como `pending`, reserva estoque e publica `order.created` via **transactional outbox**.
2. O worker da api processa o pagamento (HTTP no payment), grava `PAID` ou `PAYMENT_FAILED` e publica `order.paid` ou `order.payment_failed` pelo outbox.
3. Se o pagamento falha, a **saga** libera o estoque reservado. Se a entrega falha, há estorno.
4. O painel despacha o pedido pago (`POST /orders/{id}/ship`, token `admin`): a api grava `SHIPPED` e publica `order.shipped`. Só pedido `PAID` pode ser despachado; repetir num `SHIPPED` não muda nada.
5. O delivery ouve o `order.shipped`, agenda a entrega com TTL + DLX e publica `delivery.delivered` (ou `delivery.failed`); o worker da api aplica e publica o `order.*` correspondente.
6. O notifications avisa o cliente a cada mudança de status.
7. O web acompanha o status do pedido em tempo real por SSE.

Só a api (processo HTTP e worker) escreve no banco e publica `order.*`; payment responde por HTTP e delivery publica os próprios fatos (`delivery.*`). _(Substitui a decisão anterior de um serviço `workers` separado e de o delivery publicar `order.shipped`/`order.delivered`.)_ O envio é um comando do painel, não do delivery. _(Substitui a decisão anterior de o envio ser automático: o delivery publicava `delivery.shipped` ao consumir o `order.paid`.)_

## Infra compartilhada

- **Postgres:** banco único.
- **RabbitMQ:** eventos `order.*`, ack manual, prefetch, retry com DLQ.
- **Redis:**
  - Carrinho: hash `cart:{userId}` (produto → quantidade) com TTL renovado. No checkout vira pedido no Postgres, com o preço copiado.
  - Mais vendidos: sorted set (`ZINCRBY` por pedido pago, `ZREVRANGE` para o top 10), chaves por dia e `ZUNIONSTORE` para a semana.
  - Cache-aside do catálogo (invalidação, cache stampede).
  - Rate limiting por IP/usuário no checkout.
  - Idempotência: `SET NX` com TTL para a `Idempotency-Key`.
- **Mailpit:** SMTP local com interface web.
- **ntfy:** push real no celular.
- **Observabilidade:** `grafana/otel-lgtm` (Grafana + Loki + Prometheus + Tempo + coletor OTel) para começar; separar os componentes depois.

## Conceitos a implementar

Escolhidos: todos os abaixo. Auth com JWT entra como parte da API (ver Decisões gerais).

1. **Observabilidade** (foco principal)
   - OpenTelemetry nas três linguagens e logs estruturados com `trace_id` em toda linha.
   - Propagar `traceparent` nos headers das mensagens do RabbitMQ: um trace único web → api → fila → worker → payment → delivery.
   - Métricas RED por endpoint e por consumer, mais métricas de negócio (pedidos/min, taxa de recusa, tempo até entrega, profundidade das filas).
   - Alertas e SLOs (ex.: 99% dos checkouts abaixo de 500 ms).
2. **Estoque e concorrência:** comparar `SELECT ... FOR UPDATE`, lock otimista com coluna `version` e `UPDATE ... WHERE stock >= qty`.
3. **Máquina de estados do pedido:** `pending → paid → shipped → delivered`, `pending → payment_failed`, `shipped → delivery_failed → refunded`; transições inválidas são rejeitadas.
4. **Saga com compensação:** liberar estoque quando o pagamento falha, estorno quando a entrega falha.
5. **Idempotência nos consumers:** inbox pattern (tabela de mensagens processadas) junto com o outbox.
6. **Dinheiro em centavos, como inteiro.** Preço copiado para `order_items` no momento da compra.
7. **Status em tempo real no web via SSE.**
8. **Teste de carga com k6:** mesma carga nas três stacks, comparando latência, memória e filas no Grafana.
9. **Testcontainers** nos testes de integração das três linguagens.
10. **Testes e2e compartilhados** em `e2e/`: um pedido precisa chegar a `delivered` em qualquer stack.

## Testes e CI

Sem deploy. O CI é opcional e serve só para garantir que as três stacks continuam cumprindo o contrato: lint e testes unitários por stack, mais uma matrix que sobe o compose de cada linguagem e roda o `e2e/`. Alternativa só local: `make check` com hooks de pre-commit (lefthook).

## Ordem de construção

1. `contracts/` e `infra/compose.base.yaml`.
2. A stack mais familiar, ponta a ponta, junto com o web (incluindo login e refresh).
3. A suíte `e2e/`, que vira a lista de requisitos.
4. Portar para as outras duas linguagens até o e2e passar nelas.
5. Observabilidade completa, k6 e os extras (DLQ, graceful shutdown, correlation ID).
