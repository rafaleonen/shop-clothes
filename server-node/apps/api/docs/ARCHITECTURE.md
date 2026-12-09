# Arquitetura

Clean Architecture + Hexagonal (portas e adaptadores) + DDD completo + SOLID, organizada **por camada**. Logs com Pino atrás de uma porta `Logger`.

```
src/
├── core/            # shared kernel: AggregateRoot, Entity, ValueObject, DomainEvent, DomainError, Either
├── domain/          # entities/, value-objects/, enums/, errors/, events/, services/, repositories/ (portas)
├── application/     # casos de uso, DTOs e portas técnicas (Logger, EventPublisher, UnitOfWork, Clock, IdempotencyStore)
├── infrastructure/  # adaptadores: persistence (Drizzle, mappers, UnitOfWork), messaging (outbox, relay), redis, logging (Pino), telemetry (OpenTelemetry), clock/id
├── presentation/    # Fastify: controllers, routes, schemas Zod, plugins (JWT, request-context, erros), SSE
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
- **Observabilidade (OpenTelemetry, `infrastructure/telemetry`).** O SDK sobe antes do app (`main/instrumentation.ts`, via `--import`) e exporta traces, métricas e logs por OTLP para o `otel-lgtm`. HTTP, Fastify, ioredis e pino são instrumentados automaticamente; o RabbitMQ é instrumentado à mão (`messaging/messaging-telemetry.ts`) para o trace atravessar o outbox. `domain` e `application` não conhecem o OpenTelemetry. Detalhes em [`src/infrastructure/telemetry/README.md`](../src/infrastructure/telemetry/README.md).
- Checkout com reserva de estoque **síncrona**, na mesma transação do pedido (exceção consciente a "uma transação, um agregado"), via `StockAllocationService`. A saga compensa em dois pontos: libera o estoque quando o pagamento falha e estorna quando a entrega falha (`delivery_failed → refunded`).
