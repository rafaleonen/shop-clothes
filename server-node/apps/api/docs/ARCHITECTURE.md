# Arquitetura

Clean Architecture + Hexagonal (portas e adaptadores) + DDD completo + SOLID, organizada **por camada**. Logs com Pino atrás de uma porta `Logger`.

```
src/
├── core/            # shared kernel: AggregateRoot, Entity, ValueObject, DomainEvent, DomainError, Either
├── domain/          # entities/, value-objects/, enums/, errors/, events/, services/, repositories/ (portas)
├── application/     # casos de uso, DTOs e portas técnicas (Logger, EventPublisher, UnitOfWork, Clock, IdempotencyStore)
├── infrastructure/  # adaptadores: persistence (Drizzle, mappers, UnitOfWork), messaging (outbox, relay), redis, logging (Pino), clock/id
├── presentation/    # Fastify: controllers, routes, schemas Zod, plugins (JWT, request-context, erros), SSE
└── main/            # main.ts (telemetria primeiro), app.ts, composition-root.ts (injeção manual)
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
- Checkout com reserva de estoque **síncrona**, na mesma transação do pedido (exceção consciente a "uma transação, um agregado"), via `StockAllocationService`. A saga compensa em dois pontos: libera o estoque quando o pagamento falha e estorna quando a entrega falha (`delivery_failed → refunded`).
