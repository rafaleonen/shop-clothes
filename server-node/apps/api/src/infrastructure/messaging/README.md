# Mensageria (RabbitMQ)

Tudo o que a api faz com o RabbitMQ: publicar eventos de domínio (via **transactional outbox**) e consumir eventos de outros serviços (com **retry, DLQ e idempotência**). O contrato entre as stacks (nomes de exchanges, filas, headers e formato das mensagens) está em [`contracts/events/README.md`](../../../../../../contracts/events/README.md); este arquivo explica **a implementação em Node**.

Leia junto com o [`ARCHITECTURE.md`](../../../docs/ARCHITECTURE.md) (seção Mensageria) e o [README da persistência](../persistence/README.md) (UnitOfWork, outbox e inbox no banco).

## 1. Visão geral

```
  PUBLICAR (api → broker)                                CONSUMIR (broker → api)

  caso de uso                                            [orders] exchange topic
    │ uow.run: agregado + outbox.add(pullEvents())          │ binding por routing key
    ▼                                                       ▼
  outbox_messages (Postgres)                             fila "api.xxx" ◀──── fila "api.xxx.retry" (TTL)
    │                                                       │                      ▲
    │ OutboxRelay (loop) → PublishOutboxBatch (caso de uso) │ RabbitMqConsumer     │ erro transitório
    │   claimPending (FOR UPDATE SKIP LOCKED)               │  ack / retry / nack ─┘
    ▼                                                       │                 └── nack ─▶ [orders.dlx] ─▶ "api.xxx.dlq"
  RabbitMqPublisher (publisher confirms)                    ▼
    │                                                    MessageHandler (consumers/*.consumer.ts)
    ▼                                                       │ valida com Zod
  [orders] exchange topic ─────────────────────────────▶   ▼
                                                         caso de uso (application/use-cases)
                                                            │ idempotente pelo messageId (inbox / SET NX)
```

Duas regras guiam o desenho:

1. **O domínio e a aplicação não conhecem o RabbitMQ.** Casos de uso dependem de portas (`EventPublisher`, `OutboxRepository`, `InboxRepository`); só esta pasta importa `amqplib`.
2. **Entrega at-least-once nas duas pontas.** O publisher pode publicar de novo (crash entre o confirm e o commit), e o consumer pode receber de novo (crash entre o processamento e o ack). Por isso **todo consumer é idempotente pelo `messageId`**.

## 2. Mapa dos arquivos

| Arquivo | O que faz | Quem chama / onde | Por quê |
| --- | --- | --- | --- |
| `topology.ts` | Nomes de exchanges, routing keys e headers; `QueueDefinition`; `assertExchanges` e `assertQueueTopology` (fila + `.retry` + `.dlq`) | Publisher e consumer, no `setup` (a cada conexão); cada `consumers/*.consumer.ts` exporta a sua `QueueDefinition` | Um lugar só para o contrato; declarar é idempotente, então quem conecta garante que a topologia existe |
| `rabbitmq-connection.ts` | `connectRabbitMq`: conexão com reconexão automática; interface `RabbitMqParticipant` | `main/worker/composition-root.ts`, **uma vez**, depois de criar publisher e consumers | Canais morrem com a conexão; o `setup` de cada participante roda a cada (re)conexão e recria canal, topologia e `consume` |
| `rabbitmq-publisher.ts` | `RabbitMqPublisher`: implementa a porta `EventPublisher` com **publisher confirms** | Criado no composition-root; usado **só** pelo `PublishOutboxBatch` (relay) | `publish` só resolve quando o broker gravou: o relay só marca `published_at` depois disso |
| `rabbitmq-consumer.ts` | `RabbitMqConsumer`: liga uma fila a um `MessageHandler`; ack manual, prefetch, retry e DLQ; `stop()` para o shutdown | Um por fila, no composition-root; `stop()` no `worker.stop()` | Toda a mecânica de ack/retry/DLQ fica num lugar; os consumers de negócio só traduzem |
| `dlq-replay.ts` | `replayDeadLetters`: tira mensagens de `{fila}.dlq` e devolve à fila principal (ou só lista, no dry-run) | `pnpm dlq:replay` (`main/dlq-replay.ts`) | Reprocessar depois de corrigir a causa, sem plugin shovel no broker; ver seção 15 |
| `amqp-message.ts` | Funções **puras**: `toPublishArgs`, `toIncomingMessage`, `retryCountOf`, `toRetryPublishOptions`, `decideOnFailure`, `asError` | Publisher e consumer | Tradução e regra de decisão testadas em unit, sem broker |
| `incoming-message.ts` | `IncomingMessage` (mensagem sem amqplib), `MessageHandler`, `InvalidMessageError` | Consumers de negócio implementam `MessageHandler` | É o contrato entre a mecânica (RabbitMqConsumer) e a tradução (consumer de negócio) |
| `consumers/*.consumer.ts` | Um consumer de negócio por finalidade: `QueueDefinition` + schema Zod + chamada do caso de uso + mapeamento de erros | Embrulhado num `RabbitMqConsumer` no composition-root | Fila própria por finalidade: uma falha num não atrasa os outros |
| `outbox-relay.ts` | `OutboxRelay`: loop de polling que chama `PublishOutboxBatch` | Criado e iniciado (`start()`) no composition-root, depois do `connectRabbitMq`; `stop()` no `worker.stop()` | Só decide **quando** rodar; a regra do lote está no caso de uso (testável com fakes) |
| `rabbitmq.int.spec.ts` | Teste de integração com RabbitMQ real (Testcontainers) | `pnpm test:int` | Valida topologia, retry, DLQ e shutdown no broker de verdade |

Fora desta pasta, mas parte do fluxo:

| Arquivo | Papel |
| --- | --- |
| `application/ports/event-publisher.ts` | Porta `EventPublisher` / `OutboundMessage` |
| `application/ports/outbox.ts` | Porta `OutboxRepository` (`add`, `claimPending`, `markPublished`) |
| `application/ports/inbox.ts` | Porta `InboxRepository` (`register`) |
| `application/use-cases/outbox/publish-outbox-batch.use-case.ts` | Um lote do relay: claim → publish → markPublished, numa `UnitOfWork` |
| `infrastructure/persistence/repositories/drizzle-outbox.repository.ts` / `drizzle-inbox.repository.ts` | Adaptadores das tabelas `outbox_messages` / `inbox_messages` |
| `main/worker/composition-root.ts` | Monta tudo e define a ordem de boot e shutdown |

## 3. Topologia

| Exchange | Tipo | Uso |
| --- | --- | --- |
| `orders` | topic | Todos os eventos de pedido. Routing key = nome do evento (`order.paid`) |
| `orders.dlx` | direct | Dead-letter: recebe o `nack` sem requeue e entrega na `.dlq` da fila |

Routing keys (`RoutingKeys`): `order.created`, `order.paid`, `order.payment_failed`, `order.shipped`, `order.delivered`, `order.delivery_failed`, `order.refunded`. São o `name` de cada evento de domínio (`domain/events/order.events.ts`). Da exchange `delivery` (`DeliveryRoutingKeys`, publicadas pelo delivery): `delivery.delivered`, `delivery.failed`. Não há mais `delivery.shipped`: o envio é o `POST /orders/:id/ship` do painel, e o delivery começa pelo `order.shipped`.

Para cada `QueueDefinition` (`{ queue, bindings, exchange?, obsoleteBindings? }`), `assertQueueTopology` declara três filas (e desfaz as `obsoleteBindings`: redeclarar uma fila não apaga uma ligação antiga no broker, e o `unbindQueue` de uma ligação que não existe não falha):

| Fila | Argumentos | Para quê |
| --- | --- | --- |
| `{fila}` | DLX `orders.dlx`, routing key `{fila}.dlq`; ligada a `orders` por cada binding | Onde o consumer lê |
| `{fila}.retry` | DLX `""` (exchange padrão), routing key `{fila}` | Espera: a cópia entra com `expiration` (TTL por mensagem) e, ao expirar, volta para `{fila}` |
| `{fila}.dlq` | ligada a `orders.dlx` com a chave `{fila}.dlq` | O que falhou de vez, para inspecionar no painel e reprocessar à mão |

- O TTL é **por mensagem** (`expiration`), não `x-message-ttl` na fila: mudar `RABBITMQ_RETRY_DELAY_MS` não exige recriar a fila.
- Exchanges e filas são `durable`, e as mensagens `persistent`: sobrevivem a restart do broker.
- **`PRECONDITION_FAILED`**: declarar uma fila que já existe com argumentos diferentes falha. Mudou os argumentos? Apague a fila (painel em `http://localhost:15672`) antes de subir.
- Mensagem publicada numa routing key sem fila ligada é **descartada** pelo broker (e ainda assim confirmada). Quem cria as filas são os consumers, ao subir; um consumer de outro serviço que ainda não subiu nenhuma vez perde o que foi publicado antes.

## 4. Formato da mensagem

`toPublishArgs` (saída) e `toIncomingMessage` (entrada) seguem o contrato:

| Campo AMQP | Conteúdo |
| --- | --- |
| `messageId` | `eventId` do evento de domínio (UUID). **Chave de idempotência** |
| `type` | Nome do evento (= routing key) |
| `timestamp` | `occurredAt`, em segundos Unix |
| `contentType` / `persistent` / `appId` | `application/json` / `true` / `"api"` |
| header `aggregate-id` | Id do agregado (o pedido) |
| header `traceparent` | Contexto W3C do trace: o do span de publicação, que é filho da requisição que gravou o evento no outbox (ver [telemetria](../telemetry/README.md)) |
| header `x-retry-count` | Quantas vezes voltou do retry (ausente = primeira entrega) |
| header `x-original-routing-key` | Só nas cópias do retry e do reprocessamento da DLQ: a routing key de publicação. A volta da fila de retry passa por dead-letter, que troca a routing key pelo nome da fila; `toIncomingMessage` (por `originalRoutingKeyOf`) usa este header quando existe, então o handler sempre vê a key original |
| corpo | `payload` do evento, em JSON (datas ISO 8601, dinheiro em centavos) |

Sem `messageId`, sem `aggregate-id` ou com corpo que não é JSON, a mensagem é inválida: `toIncomingMessage` devolve `left(InvalidMessageError)` e ela vai **direto para a DLQ**, sem nem chegar ao handler.

## 5. Conexão (`rabbitmq-connection.ts`)

```ts
const rabbit = await connectRabbitMq({
  url: config.RABBITMQ_URL,
  participants: [publisher, ...consumers], // RabbitMqParticipant
  logger,
});
```

- Usa o **recovery do amqplib 2.x**: no boot, até 5 tentativas (falha rápido se o broker não existe); depois, reconexão infinita com backoff (200 ms → 10 s).
- A cada (re)conexão chama `participant.setup(model)` de todos. Por isso publisher e consumer **não** guardam canal entre conexões: recriam canal, topologia, `prefetch` e `consume` no `setup`.
- Recebe valores primitivos, não o `Config` (como o `createRedisClient`): fica fácil de usar nos testes.
- Escuta `error` (sem listener, o processo cai), `connect`, `disconnect`, `reconnect-scheduled`, `reconnect-failed`, `blocked`/`unblocked` (broker sem memória ou disco: o publish trava) e loga cada um.

## 6. Publicação: outbox → relay → publisher

A api **nunca publica direto** de um caso de uso. Publicar dentro da transação do agregado é impossível de fazer atomicamente: um commit sem publicação perde o evento, e uma publicação sem commit inventa um evento. O **transactional outbox** resolve:

1. **O caso de uso grava o evento no banco**, na mesma `UnitOfWork` do agregado:

   ```ts
   await this.uow.run(async ({ orders, outbox }) => {
     await orders.create(order);
     await outbox.add("order", order.pullEvents()); // mesma transação; o traceparent da requisição vai junto, sozinho
     return right(order.id);
   });
   ```

2. **O `OutboxRelay` acorda** (a cada `OUTBOX_RELAY_INTERVAL_MS`, ou na hora se o lote anterior veio cheio) e chama `PublishOutboxBatch.execute(batchSize)`.
3. **`PublishOutboxBatch`**, numa `UnitOfWork`:
   - `claimPending(limit)`: até `OUTBOX_RELAY_BATCH_SIZE` pendentes, das mais antigas para as mais novas, com `FOR UPDATE SKIP LOCKED` (um segundo relay em paralelo pula as travadas em vez de publicar em dobro);
   - publica uma a uma com `RabbitMqPublisher.publish`, que **só resolve com o confirm do broker**;
   - na **primeira falha, para** (preserva a ordem): as anteriores são marcadas, a que falhou e as seguintes ficam para o próximo lote;
   - `markPublished(ids)` e commit.
4. Se o processo cair depois do confirm e antes do commit, as mensagens voltam a ficar pendentes e saem de novo: **at-least-once**. Os consumers deduplicam.

Por que a publicação acontece **dentro** da `UnitOfWork` (exceção à regra de não fazer I/O externo no `run`): o `FOR UPDATE SKIP LOCKED` só segura a trava enquanto a transação está aberta.

`RabbitMqPublisher.publish` sem canal (broker fora, reconectando) lança `"RabbitMQ indisponível"`: o lote termina com `failed: true`, o relay espera e tenta de novo. O evento continua seguro no Postgres.

> **Estado atual:** o relay e o publisher estão prontos, mas ainda nenhum caso de uso grava no outbox (o checkout, que gera `order.created`, ainda não existe). Ao criar um caso de uso que altera um agregado com eventos, grave `pullEvents()` no outbox na mesma `UnitOfWork`; senão, o evento se perde.

## 7. Consumo: `RabbitMqConsumer` + consumer de negócio

Cada fila tem **duas camadas**:

| Camada | Classe | Sabe de |
| --- | --- | --- |
| Mecânica | `RabbitMqConsumer` (genérico) | amqplib, ack/nack, prefetch, retry, DLQ, shutdown |
| Tradução | `consumers/<x>.consumer.ts` (`MessageHandler`) | Zod, formato do payload, qual caso de uso chamar e o que cada erro significa |

O caso de uso, por sua vez, não sabe que existe RabbitMQ: recebe um input tipado (`eventId`, `orderId`...).

### O que acontece com cada mensagem

```
msg chega ─▶ toIncomingMessage ─▶ handler.handle(message)
                │ left                 │ resolve      │ InvalidMessageError     │ outra exceção
                ▼                      ▼              ▼                         ▼
               DLQ                    ack            DLQ                 retry? (x-retry-count < maxRetries)
                                                                          sim ─▶ cópia em {fila}.retry (confirm) + ack da original
                                                                          não ─▶ nack ─▶ DLQ
```

| Situação | O consumer de negócio faz | Resultado |
| --- | --- | --- |
| Processou (ou era duplicata) | retorna | `ack` |
| Mensagem nunca vai dar certo (payload fora do contrato, pedido inexistente) | `throw new InvalidMessageError(...)` | `nack` → DLQ, **sem** retry |
| Falha transitória (Redis fora, conflito de version, timeout) | `throw new Error(...)` (ou deixa a exceção subir) | retry com atraso, até `RABBITMQ_MAX_RETRIES`; depois DLQ |

Detalhes que importam:

- **Retry não é `nack` com requeue**: requeue devolve na hora, no começo da fila, e vira loop quente. A cópia vai para `{fila}.retry` com `expiration`, `x-retry-count + 1` e `x-original-routing-key`; **só depois do confirm** a original recebe `ack`. Um crash no meio entrega a mensagem de novo (at-least-once), nunca perde.
- **A routing key sobrevive ao retry**: quando o TTL expira, a fila de retry devolve a mensagem por dead-letter com `x-dead-letter-routing-key = {fila}`, e o `fields.routingKey` da nova entrega passa a ser o nome da fila. Consumers que despacham pela routing key (`api.delivery-status`) mandariam a mensagem para a DLQ como "routing key desconhecida"; por isso a key original viaja no header `x-original-routing-key`.
- **`prefetch`** (`RABBITMQ_PREFETCH`) é quantas mensagens ficam em processamento ao mesmo tempo por consumer: é o controle de concorrência.
- **Canal caiu no meio do ack/retry**: só loga. A mensagem não recebeu ack e o broker entrega de novo na reconexão.
- **`msg === null`**: o broker cancelou o consumer (fila apagada). Ele volta na próxima reconexão.

### Idempotência (obrigatória)

| Onde o efeito acontece | Como deduplicar | Exemplo |
| --- | --- | --- |
| Postgres | **Inbox**: `inbox.register({ messageId, consumer, processedAt })` na **mesma `UnitOfWork`** do efeito; `false` = duplicata, só `ack`. Se o efeito falhar, o rollback desfaz o registro e a próxima entrega processa de novo | `ReleaseStockOnPaymentFailed` |
| Redis | `SET NX` no `eventId` (com TTL) e o efeito no **mesmo script Lua** (atômico: sem janela entre marcar e aplicar) | `RedisBestSellersRanking.record` |

O `consumer` da inbox é o nome da fila: a mesma mensagem é processada **uma vez por consumer** (duas filas ouvindo `order.paid` processam cada uma a sua cópia).

### Consumers existentes

| Fila | Ouve | Consumer | Caso de uso | Idempotência | Erros → destino |
| --- | --- | --- | --- | --- | --- |
| `api.best-sellers` | `order.paid` | `OrderPaidBestSellersConsumer` | `RecordBestSellersOnOrderPaid` | `SET NX` no Redis | payload inválido → DLQ; Redis fora → retry |
| `api.stock-release` | `order.payment_failed` | `OrderPaymentFailedStockReleaseConsumer` | `ReleaseStockOnPaymentFailed` (compensação da saga) | inbox + unique `(order_id, product_id, type)` em `stock_movements` | payload inválido, `OrderNotFoundError`, `InvalidStockOperationError` → DLQ; `StockVersionConflictError` (depois das 3 tentativas do caso de uso) → retry |
| `api.payment` | `order.created` | `OrderCreatedPaymentConsumer` | `ProcessOrderPayment` → `MarkOrderPaid` / `MarkOrderPaymentFailed` | idempotency key `payment:{orderId}` no payment + inbox | payload inválido, pedido inexistente, transição inválida, payment 4xx → DLQ; payment fora do ar, `OrderVersionConflictError` → retry; última tentativa com payment fora do ar → `PAYMENT_FAILED` e ack |
| `api.delivery-status` | `delivery.delivered` / `.failed` (exchange `delivery`; desfaz a ligação antiga de `delivery.shipped`) | `DeliveryStatusConsumer` | `DeliverOrder` / `MarkOrderDeliveryFailed` | inbox (+ `already_applied`) | payload inválido, routing key desconhecida, pedido inexistente → DLQ; transição inválida (fora de ordem) e `OrderVersionConflictError` → retry |
| `api.refund` | `order.delivery_failed` | `OrderDeliveryFailedRefundConsumer` | `RefundOrder` → `MarkOrderRefunded` | idempotency key `refund:{orderId}` no payment + inbox | payload inválido, pedido inexistente ou fora de `DELIVERY_FAILED`, payment 4xx → DLQ; payment fora do ar, `OrderVersionConflictError` → retry |

O mapeamento comum de erros de transição fica em `consumers/order-transition-failure.ts` (`failOnTransitionError`, `rethrowGatewayError`). `QueueDefinition.exchange` escolhe a exchange da fila (padrão `orders`); retry e DLQ são iguais para as duas.

## 8. Como criar um consumer novo

1. **Caso de uso** em `application/use-cases/<assunto>/`: input tipado (inclua `eventId` e, se escreve no banco, `consumer`), sem nada de RabbitMQ. Se escreve no Postgres, registre na inbox dentro da mesma `UnitOfWork`; se escreve no Redis, use `SET NX` no `eventId`.
2. **Consumer** em `consumers/<evento>-<finalidade>.consumer.ts`:

   ```ts
   export const orderShippedNotifyQueue: QueueDefinition = {
     queue: "api.order-status-sse",          // "{serviço}.{finalidade}"
     bindings: [RoutingKeys.OrderShipped],    // ou padrões topic: "order.*"
   };

   const payloadSchema = z.object({ shippedAt: z.iso.datetime() /* ... */ });

   export class OrderShippedNotifyConsumer implements MessageHandler {
     constructor(private readonly useCase: NotifyOrderShipped) {}

     async handle(message: IncomingMessage): Promise<void> {
       const parsed = payloadSchema.safeParse(message.body);
       if (!parsed.success) {
         throw new InvalidMessageError(`order.shipped inválido (${message.messageId})`, {
           cause: parsed.error,
         });
       }
       const result = await this.useCase.execute({
         eventId: message.messageId,
         consumer: orderShippedNotifyQueue.queue,
         orderId: message.aggregateId,
         shippedAt: new Date(parsed.data.shippedAt),
       });
       if (result.isLeft()) {
         // decida: InvalidMessageError (DLQ) ou Error (retry), erro por erro
       }
     }
   }
   ```

   - Valide **o payload inteiro** com Zod: um payload fora do contrato indica um publisher com bug, e a mensagem vai para a DLQ.
   - O `orderId` vem do header `aggregate-id` (`message.aggregateId`), não do corpo.
   - Mapeie cada `left` do caso de uso: "nunca vai dar certo" → `InvalidMessageError`; "pode dar certo depois" → `Error`; duplicata → `return`.
3. **Composition root**: `new RabbitMqConsumer(queueDef, new XConsumer(new XUseCase(...)), consumerOptions, logger)` no array `consumers`. Ele entra sozinho no `connectRabbitMq` e no `worker.stop()`.
4. **Contrato**: acrescente a fila na tabela "Filas de consumer" de `contracts/events/README.md`.
5. **Testes**: `<x>.consumer.spec.ts` ao lado (unit, com o caso de uso fake: payload válido, inválido e cada `left`) e o teste do caso de uso (com `InMemoryUnitOfWork`, incluindo a duplicata).

## 9. Como publicar um evento novo

1. Evento de domínio em `domain/events/*.events.ts` com `readonly name = "order.xxx"` (é a routing key; nunca `constructor.name`), registrado pelo agregado com `addEvent`.
2. Routing key em `RoutingKeys` (`topology.ts`) e em `contracts/events/README.md`.
3. No caso de uso que altera o agregado: `outbox.add("<agregado>", entity.pullEvents())` na mesma `UnitOfWork`.
4. Nada muda no relay nem no publisher: o `type` gravado no outbox já é a routing key.

## 10. Ciclo de vida (`main/worker/composition-root.ts` e `main/worker/worker.ts`)

Tudo do RabbitMQ roda no **worker** (`pnpm dev:worker`, `node dist/worker.js`), não no processo HTTP: a api só grava no outbox e nem conecta no broker.

**Boot** (dentro de `createWorker`):

1. Postgres (`ping`) e Redis (`connect`), em `createSharedResources`: os consumers dependem deles.
2. Publisher e consumers são **criados** (ainda sem conexão).
3. `connectRabbitMq({ participants: [publisher, ...consumers] })`: conecta e roda o `setup` de todos (declara a topologia e começa a consumir).
4. `outboxRelay.start()` (só depois do publisher pronto) e a retenção (`PeriodicJob`).

Se o broker não estiver no ar, o passo 3 falha depois de 5 tentativas e o worker não sobe. Isso é proposital. A api sobe mesmo assim: os eventos esperam no outbox até o worker voltar.

**Shutdown** (`worker.ts`, em `SIGINT`/`SIGTERM`, via `worker.stop()`), nesta ordem:

| Passo | Chamada | Por quê |
| --- | --- | --- |
| 1 | `RabbitMqConsumer.stop()` (todos) | Cancela o `consume` (nada novo chega), **espera as mensagens em processamento** (ack/nack) e fecha o canal. O que não foi entregue fica na fila para a próxima instância |
| 2 | `outboxRelay.stop()` e o `stop()` da retenção | Acordam o loop se estiver dormindo e esperam o lote em andamento (commit ou rollback). O relay precisa do pg e do rabbit abertos |
| 3 | `rabbit.close()`, depois Postgres e Redis (`shared.close()`) | Fecha as conexões depois que ninguém mais as usa |

O que as últimas requisições da api gravaram no outbox sai no próximo lote de qualquer worker; nada se perde se o worker parar antes.

## 11. Configuração (`infrastructure/config/env.ts`)

| Variável | Padrão | Efeito |
| --- | --- | --- |
| `RABBITMQ_URL` | `amqp://app:app@localhost:5672` | Broker (o `guest` padrão só aceita conexão local ao container) |
| `RABBITMQ_PREFETCH` | `10` | Mensagens em processamento ao mesmo tempo, por consumer |
| `RABBITMQ_MAX_RETRIES` | `5` | Tentativas extras antes da DLQ |
| `RABBITMQ_RETRY_DELAY_MS` | `5000` | Atraso de cada nova tentativa (TTL da cópia na `.retry`) |
| `OUTBOX_RELAY_INTERVAL_MS` | `1000` | Espera do relay quando não há pendentes (ou depois de uma falha) |
| `OUTBOX_RELAY_BATCH_SIZE` | `100` | Mensagens por lote (e por transação) do relay |

## 12. Testes

| Arquivo | Tipo | Cobre |
| --- | --- | --- |
| `amqp-message.spec.ts` | unit | Tradução de/para amqplib, contador de retry, `decideOnFailure` |
| `consumers/*.consumer.spec.ts` | unit | Validação do payload e mapeamento de cada erro do caso de uso (ack / DLQ / retry) |
| `outbox-relay.spec.ts` | unit | Quando o loop roda de novo, espera, sobrevive a exceção e para |
| `application/use-cases/outbox/publish-outbox-batch.use-case.spec.ts` | unit | Ordem, parada na primeira falha, `markPublished` |
| `rabbitmq.int.spec.ts` | integração (Testcontainers, precisa do Docker) | Publicação e entrega com headers, retry até dar certo (com a routing key original em todas as tentativas), DLQ por tentativas esgotadas, mensagem inválida e sem `aggregate-id` direto na DLQ, `stop` esperando a mensagem em processamento, publish sem conexão |
| `dlq-replay.spec.ts` | unit | Routing key original (header ou `x-death`), resumo da mensagem, propriedades da cópia reprocessada |
| `dlq-replay.int.spec.ts` | integração (Testcontainers) | Dry-run sem tirar nada, replay depois do retry e direto da DLQ, `--limit`, mensagem sem routing key fica, fila inexistente |

Para testar um caso de uso disparado por evento, não suba o broker: chame o caso de uso com fakes (`InMemoryUnitOfWork`, `InMemoryBestSellersRanking`). O `rabbitmq.int.spec.ts` já garante a mecânica.

## 13. Logs

Todos estruturados (pino), com `queue`, `messageId` e `routingKey` no contexto do consumer.

| Evento | Nível | Quando |
| --- | --- | --- |
| `rabbitmq.connected` / `disconnected` / `reconnect_scheduled` / `reconnect_failed` | info / warn / warn / error | Ciclo da conexão |
| `rabbitmq.blocked` / `unblocked` | warn / info | Broker sem memória ou disco: publicações travam |
| `rabbitmq.consumer_started` / `consumer_stopped` / `consumer_cancelled_by_broker` | info / info / warn | Ciclo de cada consumer |
| `rabbitmq.message_processed` | debug | Ack depois do sucesso |
| `rabbitmq.message_retry_scheduled` | warn | Cópia na fila de retry (`attempt`, `delayMs`) |
| `rabbitmq.message_dead_lettered` | error | Foi para a DLQ (`reason`: `invalid_message` ou `max_retries_exceeded`) |
| `rabbitmq.message_failure_handling_failed` | error | Canal caiu no meio do ack/retry (a mensagem volta sozinha) |
| `outbox.relay_started` / `relay_stopped` / `relay_batch_failed` | info / info / error | Ciclo do relay; `batch_failed` = exceção (ex.: banco fora) |
| `outbox.published` / `outbox.publish_failed` | debug / warn | Resultado de cada lote |

## 14. Problemas comuns

| Sintoma | Causa provável | O que fazer |
| --- | --- | --- |
| Boot falha com `PRECONDITION_FAILED` | Fila já existe com outros argumentos | Apague a fila no painel (`:15672`) e suba de novo |
| Evento publicado não chega em ninguém | Nenhuma fila ligada à routing key quando ele saiu (o broker descarta) | Suba o consumer ao menos uma vez antes, para declarar a fila |
| Mensagens acumulando na `.dlq` | Payload fora do contrato, ou erro permanente | Veja o log `rabbitmq.message_dead_lettered` (e o painel "Mensagens nas DLQs" do dashboard); corrija e reprocesse com `pnpm dlq:replay <fila>` (ver **Reprocessar a DLQ**) |
| `outbox_messages` com `published_at` nulo crescendo | Broker fora, ou relay parado | Veja `outbox.publish_failed` / `relay_batch_failed`; quando o broker volta, o relay drena sozinho, na ordem |
| Mesmo efeito aplicado duas vezes | Consumer sem idempotência | Inbox na mesma `UnitOfWork` do efeito (Postgres) ou `SET NX` no `eventId` (Redis) |

## 15. Reprocessar a DLQ (`pnpm dlq:replay`)

Uma mensagem na `{fila}.dlq` falhou de vez (payload fora do contrato, bug, dependência fora do ar além do retry). Depois de corrigir a causa, com o worker de pé:

```bash
pnpm dlq:replay api.payment --dry-run    # só lista: messageId, routing key original, pedido, motivo, tentativas, quando caiu
pnpm dlq:replay api.payment --limit 10   # reprocessa até 10 (padrão: 100)
```

Aceita o nome com ou sem `.dlq` e usa o `RABBITMQ_URL` do `.env`. A lógica fica em `dlq-replay.ts` (`replayDeadLetters`); a CLI é `main/dlq-replay.ts`.

- Tira as mensagens com `channel.get` (sem ack) e republica **direto na fila principal** (exchange padrão), não na exchange de origem: só o consumer que falhou reprocessa; as outras filas ligadas ao mesmo evento já processaram a cópia delas.
- A routing key original vai em `x-original-routing-key`: do próprio header (a mensagem passou pelo retry) ou do `x-death` da fila principal (foi direto para a DLQ). Sem nenhum dos dois, a mensagem **fica** na DLQ e a CLI avisa.
- A cópia recomeça as tentativas (sem `x-retry-count`) e sai sem os headers de dead-letter (`x-death`, `x-first-death-*`, `x-last-death-*`). O `messageId` é o mesmo: a inbox continua deduplicando (uma mensagem que caiu na DLQ não gravou na inbox, porque o rollback desfez).
- Cada mensagem só recebe `ack` na DLQ depois do confirm da cópia: um crash no meio, no pior caso, deixa uma cópia a mais, que a inbox descarta. As que ficam (dry-run, sem routing key) voltam à DLQ no fim (`nack` com requeue), não no meio, senão o `get` seguinte pegaria a mesma de novo.
- Voltou para a DLQ de novo: a causa não foi corrigida. Não há proteção contra loop manual (cada rodada é um comando).

## Pendências

- **Alerta** de DLQ com mensagens e de SLO do checkout: o dashboard mostra (painéis com limiar), mas nada avisa sozinho. Faltaria uma regra de alerta no Grafana (provisioning em `infra/otel-lgtm`).
- **Delivery e notification** não têm `dlq:replay`: as DLQs deles (`delivery.*.dlq`, `notification.*.dlq`) ainda se reprocessam pelo painel. A lógica de `dlq-replay.ts` é a mesma; bastaria copiar (como o resto da mensageria desses serviços).
