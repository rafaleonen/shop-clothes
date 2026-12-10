# Payment Node (`server-node/apps/payment`)

Simulador de gateway de pagamento (Express 5 + Zod + pino). Contrato em [`contracts/payment.openapi.yaml`](../../../contracts/payment.openapi.yaml), escrito à mão e igual nas três stacks. O contexto do projeto todo está no `AGENTS.md` da raiz do repositório.

## Como funciona

- **Assíncrono, com webhook.** `POST /payments` e `POST /refunds` só aceitam (202, `status: PENDING`). Depois de `PROCESSING_DELAY_MS`, o gateway decide o resultado e faz um `POST` em `WEBHOOK_URL` com `payment.approved`, `payment.declined` ou `refund.succeeded`. `GET /payments/:id` e `GET /refunds/:id` devolvem o estado atual.
- **Pendente na api:** o worker da api (`HttpPaymentGateway`) ainda espera a v1 do contrato (201 com o resultado), e a rota de webhook da api ainda não existe. Até lá, o fluxo de pedido não avança com este serviço.
- **Regras pelo final do cartão:** em `src/gateway/card-behavior.ts` (funções puras), com a tabela no contrato. A disponibilidade (503) é decidida no aceite e o resultado (aprovado ou recusado), no processamento.
- **Idempotência:** `Idempotency-Key` por endpoint (`InMemoryIdempotencyStore`). Mesma chave e mesmo corpo → 202 com o estado atual e `Idempotent-Replayed: true`, sem novo processamento nem novo webhook. Outro corpo → 409. Um 503 também registra a chave, para contar as tentativas do final `0003`.
- **Webhook at-least-once** (`src/webhook/webhook-sender.ts`): só um 2xx confirma a entrega. Qualquer outro status, timeout (`WEBHOOK_TIMEOUT_MS`) ou erro de rede agenda uma nova tentativa pelos atrasos de `WEBHOOK_RETRY_DELAYS_MS`. Esgotadas as tentativas, loga `webhook.gave_up` e desiste. Headers: `Webhook-Id` (= `id` do evento, para a api deduplicar), `Webhook-Attempt` e o `traceparent` da requisição original.
- **Estado em memória** (`InMemoryGatewayStore`): reiniciar perde pagamentos, chaves e entregas pendentes. No shutdown (SIGTERM/SIGINT), o `TimerScheduler` cancela processamentos e novas tentativas que ainda não rodaram.
- Sem Clean Architecture: as rotas (`src/http`) validam com Zod e chamam o `PaymentGateway` (`src/gateway/payment-gateway.ts`) direto. As dependências (clock, ids, scheduler, notifier) entram pelo construtor, e os testes trocam por fakes (`src/test-support`).
- Ainda sem SDK do OpenTelemetry: o `traceparent` é só repassado do `POST` para o webhook.

## Configuração (`src/config/env.ts`, exemplo em `.env.example`)

| Variável | Padrão | O que faz |
| --- | --- | --- |
| `PORT` | `8081` | Porta HTTP |
| `LOG_LEVEL` / `LOG_PRETTY` | `info` / `false` | pino |
| `LATENCY_MS` | `0` | Espera antes de tratar cada `POST` |
| `FAILURE_RATE` | `0` | Chance (0 a 1) de 503 aleatório |
| `RETRY_AFTER_SECONDS` | `1` | Header `Retry-After` do 503 |
| `PROCESSING_DELAY_MS` | `2000` | Do 202 ao processamento e ao webhook |
| `WEBHOOK_URL` | `http://localhost:8080/webhooks/payments` | Para onde vai o webhook |
| `WEBHOOK_TIMEOUT_MS` | `3000` | Timeout de cada tentativa |
| `WEBHOOK_RETRY_DELAYS_MS` | `1000,5000,30000` | Atrasos entre as tentativas (N valores = até N + 1 tentativas) |

## Comandos

| Comando | O que faz |
| --- | --- |
| `pnpm dev` | Sobe em watch (lê `.env` se existir) |
| `pnpm build` → `pnpm start` | Build (`dist/server.js`) e execução |
| `pnpm test` | Testes unitários (`*.spec.ts`, ao lado do código; rotas com supertest) |
| `pnpm lint` / `pnpm typecheck` | ESLint type-checked / `tsc` |
| `pnpm check` | Os três |

Antes de concluir uma alteração: `pnpm check` passando. Mudou o comportamento HTTP ou o webhook: atualize `contracts/payment.openapi.yaml`.
