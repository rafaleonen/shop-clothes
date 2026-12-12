# Notification Node (`server-node/apps/notification`)

Notifica o cliente a cada mudança de status do pedido, por e-mail (nodemailer → SMTP do Mailpit) e push no celular (ntfy, tópico `phone-{phone}`). Worker sem HTTP: RabbitMQ (amqplib) + Postgres só leitura (pg) + Redis (ioredis) + Zod + pino. Contrato das mensagens em [`contracts/events/README.md`](../../../contracts/events/README.md). O contexto do projeto todo está no `AGENTS.md` da raiz do repositório.

## Fluxo

```
[orders] --order.*--> notification.email  (OrderNotificationHandler + EmailNotifier) --> Mailpit
         --order.*--> notification.push   (OrderNotificationHandler + NtfyNotifier)  --> ntfy phone-{phone}

OrderNotificationHandler (uma instância por fila):
  1. Redis: notification:{canal}:{messageId} existe? → ack sem reenviar
  2. Postgres: SELECT ... FROM orders JOIN users WHERE orders.id = aggregate-id
  3. buildOrderMessage (texto pt-BR por evento) → notifier.send
  4. Redis: SET notification:{canal}:{messageId} EX ttl
```

- **Ouve os 7 `order.*`** (`created`, `paid`, `payment_failed`, `shipped`, `delivered`, `delivery_failed`, `refunded`).
- **Uma fila por canal:** uma falha do SMTP vai para o retry sem reenviar o push, e vice-versa. Cada fila tem a sua `.retry` e `.dlq` (por `orders.dlx`), como na api.
- **Destinatário no Postgres, só leitura.** Os eventos não trazem e-mail nem telefone (e alguns nem o `userId`), então o serviço busca o dono do pedido pelo header `aggregate-id`. Depende só de `orders.user_id` e `users.{id,name,email,phone}`. Nunca escreve no banco: o schema é da api.
- **Idempotência no Redis, por canal** (o notification não tem banco próprio): a chave é marcada **depois** do envio, com TTL (padrão 7 dias, como a inbox da api). Um crash entre o envio e a marca reenvia o aviso: at-least-once, melhor duplicar que perder.
- **Erros:** routing key fora de `order.*`, payload fora do contrato ou pedido inexistente → `InvalidMessageError` → DLQ direto. Postgres, Redis, SMTP ou ntfy fora (ou ntfy com resposta não 2xx) → retry. Usuário sem telefone → push `skipped` (log `notification.skipped`), marcada como tratada.
- **ntfy:** POST em `{NTFY_URL}/phone-{phone}`, com o corpo em texto e `Title`, `Tags` e `Priority` nos headers. Título com acento vai em RFC 2047 (`=?UTF-8?B?...?=`), que o ntfy decodifica. O `ntfy-phones` do `infra/compose.base.yml` assina os tópicos dos usuários do seed.
- **`traceparent`:** só vai para o log. Ainda sem SDK do OpenTelemetry.
- **Routing key no retry:** a cópia do retry leva a key original no header `x-original-routing-key`, porque a volta da fila de retry é por dead-letter e troca a key pelo nome da fila; `toIncomingMessage` usa o header (`originalRoutingKeyOf`). Sem ele, toda mensagem que passasse pelo retry iria para a DLQ como routing key inesperada. Contrato em `contracts/events/README.md`.
- `src/messaging` é uma cópia adaptada do delivery, só com o lado do consumo (conexão com recovery, consumer com retry/DLQ e topologia). Candidata a virar `packages/messaging`.
- Os handlers (`src/notifications`) dependem das portas `Notifier`, `RecipientDirectory` e `Deduplicator`. Os adaptadores ficam em `src/notifications/*-notifier.ts` e `src/infrastructure`.

## Configuração (`src/config/env.ts`, exemplo em `.env.example`)

| Variável | Padrão | O que faz |
| --- | --- | --- |
| `RABBITMQ_URL` | `amqp://app:app@localhost:5672` | Broker |
| `RABBITMQ_PREFETCH` | `10` | Mensagens sem ack por consumer |
| `RABBITMQ_MAX_RETRIES` / `RABBITMQ_RETRY_DELAY_MS` | `5` / `5000` | Retry antes da DLQ |
| `DATABASE_URL` | `postgres://app:app@localhost:5432/shop` | Postgres, só leitura |
| `REDIS_URL` | `redis://localhost:6379` | Idempotência |
| `NOTIFICATION_DEDUP_TTL_SECONDS` | `604800` (7 dias) | TTL da marca de enviado |
| `SMTP_HOST` / `SMTP_PORT` | `localhost` / `1025` | SMTP do Mailpit (sem auth nem TLS) |
| `MAIL_FROM` | `Shop Clothes <no-reply@shop.local>` | Remetente |
| `NTFY_URL` | `http://localhost:8090` | Servidor do ntfy |
| `LOG_LEVEL` / `LOG_PRETTY` | `info` / `false` | pino |

## Comandos

| Comando | O que faz |
| --- | --- |
| `pnpm dev` | Sobe o worker em watch (lê `.env` se existir) |
| `pnpm build` → `pnpm start` | Build (`dist/worker.js`) e execução |
| `pnpm test` | Unitários (`*.spec.ts`, ao lado do código) |
| `pnpm test:int` | Integração com Testcontainers (RabbitMQ, Postgres e Redis; precisa do Docker), com notifiers fake |
| `pnpm lint` / `pnpm typecheck` | ESLint type-checked / `tsc` |
| `pnpm check` | typecheck, lint e unitários |

Para ver de verdade: e-mails em http://localhost:8025 (Mailpit) e pushes em http://localhost:8090/phone-5511900000001 (ntfy) ou no log do `ntfy-phones`.

Antes de concluir uma alteração: `pnpm check` passando (e `pnpm test:int` se mexeu em `src/messaging` ou `src/infrastructure`). Mudou fila ou routing key: atualize `contracts/events/README.md`.
