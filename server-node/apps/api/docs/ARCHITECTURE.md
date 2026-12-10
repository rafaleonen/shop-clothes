# Arquitetura

Clean Architecture + Hexagonal (portas e adaptadores) + DDD completo + SOLID, organizada **por camada**. Logs com Pino atrás de uma porta `Logger`.

```
src/
├── core/            # shared kernel: AggregateRoot, Entity, ValueObject, DomainEvent, DomainError, Either
├── domain/          # entities/, value-objects/, enums/, errors/, events/, services/, repositories/ (portas)
├── application/     # casos de uso, DTOs e portas técnicas (Logger, EventPublisher, UnitOfWork, Clock, IdempotencyStore)
├── infrastructure/  # adaptadores: persistence (Drizzle, mappers, UnitOfWork), messaging (outbox, relay), redis, logging (Pino), telemetry (OpenTelemetry), clock/id
├── presentation/    # Fastify: controllers, routes, schemas Zod, plugins (autenticação por audience, request-context, erros), cookie (HttpOnlyCookie), SSE
└── main/            # instrumentation.ts (telemetria primeiro, via --import), server.ts, app.ts, composition-root.ts (injeção manual)
```

**Regra de dependência:** `core` não importa nada; `domain` → `core`; `application` → `domain`, `core`; `infrastructure` → `application`, `domain`, `core`; `presentation` → `application`, `core` (nunca `infrastructure`); `main` importa tudo.

**Decisões:**

- DDD completo: agregados com invariantes, value objects imutáveis (`Money`, `Quantity`, `Sku`, ...), eventos de domínio, domain services e linguagem ubíqua.
- Portas de repositório ficam em `domain/repositories`; portas técnicas ficam em `application/ports`.
- Repositórios expõem `create` e `update` separados, nunca um `save` que decide sozinho entre inserir e atualizar.
- O mapeamento entidade ↔ tabela (mapper de persistência) fica em `infrastructure`, não na entidade.
- Injeção de dependência manual no `composition-root.ts`. Se crescer, migrar para awilix (escopo por requisição); o container só existe em `main/`.
- Módulos/agregados conversam por portas, e a consistência dentro do banco usa `UnitOfWork`.
- **Projeções (read models) não são domínio.** Visões derivadas para leitura, como o ranking de mais vendidos, ficam atrás de uma porta em `application/ports` (`BestSellersRanking`), com adaptador em `infrastructure/redis/read-models`. São alimentadas por eventos (`order.paid`) através de um consumer em `infrastructure/messaging/consumers`, que valida a mensagem (Zod) e chama um caso de uso; o caso de uso não conhece o RabbitMQ. Como a entrega é at-least-once, toda projeção precisa ser idempotente pelo `eventId`.
- **Mensageria (RabbitMQ, `infrastructure/messaging`).** Contrato em `contracts/events/README.md`.
  - `connectRabbitMq` conecta com reconexão automática (recovery do amqplib 2.x). Publisher e consumers são *participantes*: o `setup` de cada um roda a cada (re)conexão e recria canal, topologia e `consume`.
  - `RabbitMqPublisher` implementa a porta `EventPublisher` com publisher confirms (quem usa é o relay do outbox).
  - `RabbitMqConsumer` liga uma fila a um `MessageHandler`: ack manual, prefetch, retry com fila de atraso e DLQ. Cada consumer de negócio (`consumers/*.consumer.ts`) só valida a mensagem (Zod) e chama um caso de uso; não conhece o amqplib.
  - **Relay do outbox:** `OutboxRelay` (loop de polling em `infrastructure/messaging`) chama o caso de uso `PublishOutboxBatch`, que numa `UnitOfWork` pega pendentes com `FOR UPDATE SKIP LOCKED`, publica com confirm e marca `published_at`. Para no primeiro erro (mantém a ordem); lote cheio roda de novo na hora. Para antes do Postgres no shutdown.
  - **Inbox:** consumers que escrevem no banco registram `(messageId, consumer)` na mesma `UnitOfWork` do efeito (`inbox.register`); `false` = duplicata, só `ack`.
  - Tradução entre o nosso formato e o do amqplib fica em funções puras (`amqp-message.ts`), testadas sem broker.
  - Shutdown: para os consumers (esperando as mensagens em processamento), fecha o Fastify, depois as conexões.
- **HTTP (`presentation`).** Cada recurso tem schemas Zod (`schemas/*.schemas.ts`: params, query, body, resposta; ids validados como uuid para um id malformado dar 400, não 500), um presenter (`presenters/*.presenter.ts`: entidade → JSON), um controller (`controllers/*.controller.ts`: recebe params/query/body já validados e tipados, não o `FastifyRequest`; chama o caso de uso; `left` → `handleDomainError`, que escolhe o status pelo `kind`) e um plugin de rotas (`routes/*.routes.ts`) que recebe o controller e os hooks de autenticação por opção. Quem monta casos de uso e controllers é `main/http-dependencies.ts` (`createHttpDependencies`), chamado pelo composition-root com os repositórios Drizzle e pelos testes com os em memória; `buildApp` recebe o resultado (`http`) e o repassa ao `registerRoutes`.
  - Validação de entrada: o schema Zod da rota (`params`, `querystring`, `body`) é aplicado pelo `validatorCompiler` antes do handler; sem `safeParse` no controller. A falha vira 400 no error handler global (`handleSchemaValidationError`): `{ code: "VALIDATION_ERROR", message, location, issues: [{ field, message }] }`. Regras de negócio dos valores (formato do slug, nome vazio) ficam nos VOs e dão 422 com `field`.
  - Categorias: leitura pública (`GET /categories`, `/categories/:id`, `/categories/slug/:slug`); `POST`, `PATCH` e `DELETE` exigem audience `admin`.
  - Sessões (`use-cases/sessions`): `Login`, `Signup` (reusa o `CreateUser`), `RefreshSession` e `Logout`. A parte comum de login e signup (gravar o refresh token e assinar o access token) é o `SessionIssuer`, que não é caso de uso. O `SessionController` devolve o access token no corpo e grava o refresh token no `HttpOnlyCookie` da audience; refresh recusado apaga o cookie. `audience.ts` converte o `aud` do JWT (`store`/`admin`) no enum do domínio (`AudienceEnum`: `STORE`/`ADMIN`).
  - Usuários: cadastro em `POST /sessions/signup`; `/users/me` (`GET`, `PATCH`, `PATCH /password`) com token `store`, e o id vem do `sub` do token (`requireAuth(request).sub`), nunca do body; consultas (`GET /users?role=`, padrão `CUSTOMER`; `/users/:id`; `/users/by-email?email=`) com token `admin`. O presenter nunca expõe o `passwordHash`.
- **Autenticação (`presentation/plugins`, `presentation/cookie`).** Regras gerais no `AGENTS.md` da raiz (audiences `store` e `admin`, sem `role` no token).
  - Porta `TokenGenerator` em `application/ports`; adaptador `JoseTokenGenerator` (`jose`, HS256, `iss` e `aud` conferidos no `verify`) em `infrastructure/crypto`. Nos testes, `FakeTokenGenerator` (`"fake-token:<aud>:<sub>"`).
  - `makeAuthenticate(tokens, aud)` gera um hook `onRequest`: lê `Authorization: Bearer`, verifica na audience pedida e grava o payload em `request.auth`; sem token, inválido ou de outra audience → `UnauthorizedError` (401). Uso: `app.get(url, { onRequest: authenticateAdmin }, handler)`.
  - O caso de uso não sabe de token nem de audience: recebe o `userId` (`request.auth.sub`) só quando a regra precisa dele (carrinho, checkout, pedidos do cliente).
  - Refresh token em cookie: `@fastify/cookie` é registrado no `app.ts` e o `HttpOnlyCookie` (`read`/`set`/`clear`) encapsula nome, `path`, `maxAge`, `HttpOnly`, `SameSite=Strict` e `Secure`. A rota de refresh lê o cookie e grava o novo na rotação; o logout o limpa.
- **Observabilidade (OpenTelemetry, `infrastructure/telemetry`).** O SDK sobe antes do app (`main/instrumentation.ts`, via `--import`) e exporta traces, métricas e logs por OTLP para o `otel-lgtm`. HTTP, Fastify, ioredis e pino são instrumentados automaticamente; o RabbitMQ é instrumentado à mão (`messaging/messaging-telemetry.ts`) para o trace atravessar o outbox. `domain` e `application` não conhecem o OpenTelemetry. Detalhes em [`src/infrastructure/telemetry/README.md`](../src/infrastructure/telemetry/README.md).
- Checkout com reserva de estoque **síncrona**, na mesma transação do pedido (exceção consciente a "uma transação, um agregado"), via `StockAllocationService`. A saga compensa em dois pontos: libera o estoque quando o pagamento falha e estorna quando a entrega falha (`delivery_failed → refunded`).
