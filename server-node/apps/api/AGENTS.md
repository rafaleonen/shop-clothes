# API Node (`server-node/apps/api`)

API HTTP do ecommerce (Fastify + Zod + Drizzle), dona do Postgres: catálogo, carrinho, checkout, pedidos e SSE de status. O contexto do projeto todo está no `AGENTS.md` da raiz do repositório.

## Leia antes de alterar

| Documento | Quando ler |
| --- | --- |
| [`docs/ARCHITECTURE.md`](./docs/ARCHITECTURE.md) | Sempre: camadas, regra de dependência e decisões |
| [`docs/DOMAIN.md`](./docs/DOMAIN.md) | Ao mexer em `src/domain` ou `src/core` (VOs, entidades, eventos, erros, repositórios, `Either`) |
| [`docs/TESTING.md`](./docs/TESTING.md) | Ao escrever ou alterar testes |
| [`src/infrastructure/persistence/README.md`](./src/infrastructure/persistence/README.md) | Ao mexer em banco: schema (drizzle-kit pull), mappers, repositórios, `UnitOfWork` e repositórios em memória |

## Comandos

| Comando | O que faz |
| --- | --- |
| `pnpm test` | Testes unitários (`*.spec.ts`) |
| `pnpm test:int` / `test:e2e` | Integração (Testcontainers, precisa do Docker) / e2e |
| `pnpm test:all` | Os três projetos do Vitest |
| `pnpm lint` / `pnpm lint:fix` | ESLint (type-checked) |
| `./node_modules/.bin/tsc --noEmit -p .` | Type-check (TS 7) |

Antes de concluir uma alteração: type-check, lint e `pnpm test` passando.

O typescript-eslint ainda não suporta TS 7: o pacote `typescript` é um alias para `@typescript/typescript6` (usado pelas ferramentas) e `@typescript/native` fornece o `tsc` 7.
