# Delivery Node (`server-node/apps/delivery`)

Simulador de entrega: um worker sem HTTP, só RabbitMQ (amqplib + Zod + pino). **Sempre entrega.** Contrato das mensagens em [`contracts/events/README.md`](../../../contracts/events/README.md). O contexto do projeto todo está no `AGENTS.md` da raiz do repositório.

## Fluxo

```
[orders] --order.paid--> delivery.schedule  (OrderPaidHandler)
                            1. publica delivery.shipped { shippedAt } --> [delivery]
                            2. agenda { orderId } numa delivery.wait.{N}s (N sorteado)
delivery.wait.{N}s  (x-message-ttl = N s, sem consumer) --expira--> delivery.deliver
delivery.deliver  (DeliverHandler)
                            publica delivery.delivered { deliveredAt } --> [delivery]
```

Quem consome os fatos é a api, na fila `api.delivery-status` (aplica `SHIPPED` e `DELIVERED` com a data do payload).

- **Uma fila de espera por atraso** (`delivery.wait.180s` ... `delivery.wait.300s`, de `delayBuckets`). Com TTL por mensagem numa fila só, uma espera longa na frente seguraria as curtas atrás dela, porque o RabbitMQ só expira a mensagem da frente. O atraso está no nome: mudar a config cria filas novas, sem `PRECONDITION_FAILED`. As filas antigas ficam no broker; se quiser, apague-as no painel.
- **Ordem e ack:** o `shipped` é publicado (com confirm) antes do agendamento, e o `ack` do `order.paid` só sai depois dos dois. Um crash no meio reentrega o `order.paid`.
- **Idempotência sem banco:** o `message_id` dos fatos é determinístico (`factId`, UUID v5 de `{orderId}:{fato}`). Uma reentrega republica o mesmo fato com o mesmo id, e a inbox da api descarta a cópia.
- **Agendamentos sobrevivem a restart:** ficam nas filas de espera do broker, que são duráveis, e não em memória.
- **Retry e DLQ** iguais aos da api (`{fila}.retry` com TTL por mensagem e `{fila}.dlq` por `orders.dlx`). Mensagem sem `message_id` ou `aggregate-id`, routing key inesperada ou agendamento com `orderId` diferente do `aggregate-id` → DLQ direto. Broker fora na publicação → retry.
- **`traceparent`:** copiado do `order.paid` para o agendamento e para os dois fatos. Ainda sem SDK do OpenTelemetry.
- `src/messaging` é uma cópia adaptada de `api/src/infrastructure/messaging`: conexão com recovery, consumer com retry/DLQ e topologia. Candidata a virar `packages/messaging`.
- Os handlers (`src/delivery`) dependem da porta `DeliveryPublisher`, não do amqplib. O adaptador é o `RabbitMqDeliveryPublisher`, que no `setup` declara as filas de espera e a `delivery.deliver` antes de os consumers começarem.

## Configuração (`src/config/env.ts`, exemplo em `.env.example`)

| Variável | Padrão | O que faz |
| --- | --- | --- |
| `RABBITMQ_URL` | `amqp://app:app@localhost:5672` | Broker |
| `RABBITMQ_PREFETCH` | `10` | Mensagens sem ack por consumer |
| `RABBITMQ_MAX_RETRIES` / `RABBITMQ_RETRY_DELAY_MS` | `5` / `5000` | Retry antes da DLQ |
| `DELIVERY_MIN_DELAY_MS` / `DELIVERY_MAX_DELAY_MS` | `180000` / `300000` | Faixa da espera entre o shipped e o delivered (mínimo 1 s) |
| `DELIVERY_DELAY_STEP_MS` | `30000` | Degrau: uma fila de espera por valor |
| `LOG_LEVEL` / `LOG_PRETTY` | `info` / `false` | pino |

## Comandos

| Comando | O que faz |
| --- | --- |
| `pnpm dev` | Sobe o worker em watch (lê `.env` se existir) |
| `pnpm build` → `pnpm start` | Build (`dist/worker.js`) e execução |
| `pnpm test` | Unitários (`*.spec.ts`, ao lado do código) |
| `pnpm test:int` | Integração com Testcontainers (`rabbitmq:4-alpine`, precisa do Docker): o fluxo inteiro com espera de 1 s |
| `pnpm lint` / `pnpm typecheck` | ESLint type-checked / `tsc` |
| `pnpm check` | typecheck, lint e unitários |

Antes de concluir uma alteração: `pnpm check` passando (e `pnpm test:int` se mexeu em `src/messaging`). Mudou mensagem, fila ou routing key: atualize `contracts/events/README.md`.
