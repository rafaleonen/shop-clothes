# API Node (`server-node/apps/api`)

API HTTP do ecommerce (Fastify + Zod + Drizzle), dona do Postgres: catálogo, carrinho, checkout, pedidos e SSE de status. Junto, no mesmo código e na mesma imagem, o worker da api (`src/main/worker`): relay do outbox, consumers do RabbitMQ e retenção. O contexto do projeto todo está no `AGENTS.md` da raiz do repositório.

## Leia antes de alterar

| Documento | Quando ler |
| --- | --- |
| [`docs/ARCHITECTURE.md`](./docs/ARCHITECTURE.md) | Sempre: camadas, regra de dependência e decisões |
| [`docs/DOMAIN.md`](./docs/DOMAIN.md) | Ao mexer em `src/domain` ou `src/core` (VOs, entidades, eventos, erros, repositórios, `Either`) |
| [`docs/TESTING.md`](./docs/TESTING.md) | Ao escrever ou alterar testes |
| [`src/infrastructure/persistence/README.md`](./src/infrastructure/persistence/README.md) | Ao mexer em banco: schema (drizzle-kit pull), mappers, repositórios, `UnitOfWork` e repositórios em memória |
| [`src/infrastructure/telemetry/README.md`](./src/infrastructure/telemetry/README.md) | Ao mexer em observabilidade: SDK do OpenTelemetry, traces, métricas, logs com `trace_id`, propagação pelo outbox/RabbitMQ e onde ver no Grafana |
| [`src/infrastructure/messaging/README.md`](./src/infrastructure/messaging/README.md) | Ao mexer em RabbitMQ: topologia, publicação via outbox, consumers, retry/DLQ, idempotência e ordem de boot/shutdown |

## Comandos

| Comando | O que faz |
| --- | --- |
| `pnpm dev` / `pnpm dev:worker` | Sobe a api (HTTP) / o worker (relay do outbox, consumers, retenção), em watch. São dois processos: para o fluxo completo, rode os dois |
| `pnpm build` → `pnpm start` / `start:worker` | Um build com os dois entrypoints (`dist/server.js`, `dist/worker.js`); mesma imagem, comandos diferentes |
| `pnpm test` | Testes unitários (`*.spec.ts`) |
| `pnpm test:int` / `test:e2e` | Integração (Testcontainers, precisa do Docker) / e2e |
| `pnpm test:all` | Os três projetos do Vitest |
| `pnpm lint` / `pnpm lint:fix` | ESLint (type-checked) |
| `./node_modules/.bin/tsc --noEmit -p .` | Type-check (TS 7) |
| `pnpm dlq:replay <fila> [--limit N] [--dry-run]` | Devolve as mensagens de `{fila}.dlq` à fila principal, com a routing key original (ver o README de mensageria). `--dry-run` só lista |
| `pnpm openapi:export` / `openapi:check` | Grava `contracts/openapi.yaml` a partir das rotas (sem banco nem Redis) / só confere se está atualizado (sai com 1) |

Antes de concluir uma alteração: type-check, lint e `pnpm test` passando. Mudou rota ou schema HTTP: `pnpm openapi:export`.

O typescript-eslint ainda não suporta TS 7: o pacote `typescript` é um alias para `@typescript/typescript6` (usado pelas ferramentas) e `@typescript/native` fornece o `tsc` 7.
