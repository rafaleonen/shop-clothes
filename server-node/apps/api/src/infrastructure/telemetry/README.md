# Telemetria (OpenTelemetry)

A api exporta **traces, métricas e logs** por OTLP/HTTP para o `grafana/otel-lgtm` do `infra/compose.base.yml` (coletor OTel → Tempo, Prometheus e Loki). Grafana em `http://localhost:3001`.

Leia junto com o [`ARCHITECTURE.md`](../../../docs/ARCHITECTURE.md) e o [README da mensageria](../messaging/README.md).

## 1. Como sobe

```
node --import ./instrumentation  ──▶  SDK iniciado + hook ESM  ──▶  server.ts (ou worker.ts) carrega o app (já instrumentado)
```

| Arquivo | Papel |
| --- | --- |
| `main/instrumentation.ts`, `main/worker/instrumentation.ts` | Entrypoints do `--import` (api e worker). Chamam `startTelemetry(serviceName)` (`main/start-telemetry.ts`), que lê `loadTelemetryConfig()`, registra o hook do `import-in-the-middle` (`module.registerHooks`) e inicia o SDK. **Precisa rodar antes do app**: as instrumentações trocam funções dos módulos quando eles carregam |
| `telemetry/otel-sdk.ts` | `createTelemetrySdk`: resource (`service.name` = `api` ou `api-worker`, `service.namespace=shop-clothes`), exporters OTLP e instrumentações |
| `telemetry/telemetry-lifecycle.ts` | Ponte para o `server.ts` / `worker.ts` chamar `shutdownTelemetry()` no fim do graceful shutdown (envia o que está no buffer) |
| `telemetry/trace-context.ts` | `currentTraceHeaders()` / `contextFromHeaders()`: contexto de trace ↔ headers W3C (`traceparent`) |
| `messaging/messaging-telemetry.ts` | Spans e métrica do RabbitMQ, feitos à mão (ver seção 3) |

Scripts: `pnpm dev` e `pnpm start` já passam o `--import`. **Rodou sem ele, não há telemetria** (o app funciona normalmente).

### Variáveis de ambiente

| Variável | Padrão | Para quê |
| --- | --- | --- |
| `OTEL_SDK_DISABLED` | `false` | `true` desliga tudo (ex.: sem o otel-lgtm de pé) |
| `OTEL_METRIC_EXPORT_INTERVAL` | `15000` | Intervalo de envio das métricas (ms) |
| `OTEL_EXPORTER_OTLP_ENDPOINT` | `http://localhost:4318` | Coletor. No compose, `http://otel-lgtm:4318` |
| `OTEL_TRACES_SAMPLER` / `_ARG` | `parentbased_always_on` | Amostragem (lido pelo SDK) |
| `OTEL_LOG_LEVEL` | `info` | Log interno do SDK (`debug` para investigar exportação) |

As duas primeiras são validadas com Zod (`loadTelemetryConfig`); as outras são as padrão do OpenTelemetry, lidas pelo próprio SDK.

## 2. O que é instrumentado

| Fonte | Como | O que gera |
| --- | --- | --- |
| HTTP (`node:http`) | `@opentelemetry/instrumentation-http` | Span SERVER por requisição; métrica `http.server.request.duration` |
| Fastify | `@fastify/otel` (`registerOnInitialization`) | Spans de hooks e handler; preenche `http.route` (sem ele a métrica não separa por rota) e `http.request.id` (= `reqId` dos logs) |
| Postgres (`pg`) | `@opentelemetry/instrumentation-pg` | Span CLIENT por query (`pg.query:SELECT shop`, com o SQL e sem os parâmetros) e métricas `db.client.operation.duration` e `db.client.connection.*` (pool). Só dentro de um trace (`requireParentSpan`): o polling do relay do outbox não vira um trace por segundo. Sem span de "pegar conexão do pool" (`ignoreConnectSpans`) |
| Redis (ioredis) | `@opentelemetry/instrumentation-ioredis` | Span CLIENT por comando |
| Logs (pino) | `@opentelemetry/instrumentation-pino` | `trace_id`, `span_id`, `trace_flags` em toda linha logada dentro de um span, e cópia de cada log para o Loki |
| Runtime | `@opentelemetry/instrumentation-runtime-node` | Event loop (delay, utilização), GC, heap |
| RabbitMQ | **à mão** (`messaging-telemetry.ts`) | Spans PRODUCER/CONSUMER e `messaging.process.duration` |

`/health`, `/docs` e `/openapi.json` ficam fora dos traces (só poluiriam o Tempo).

O `domain` e a `application` não importam o OpenTelemetry: tudo fica em `infrastructure` e `main`.

## 3. Um trace atravessando o outbox e o RabbitMQ

```
POST /checkout (SERVER)                                   ← instrumentation-http + @fastify/otel
  └─ outbox.add  → grava headers.traceparent = span atual   ← DrizzleOutboxRepository (currentTraceHeaders)
        … commit; segundos depois, o relay (sem contexto nenhum) …
  └─ publish order.paid (PRODUCER)   pai = traceparent do outbox; a mensagem sai com o traceparent DESTE span
        └─ process api.best-sellers (CONSUMER)   pai = traceparent da mensagem
              ├─ pg.query (CLIENT, Postgres: inbox, estoque...)
              ├─ ZINCRBY / EVAL (CLIENT, Redis)
              └─ logs do consumer com o mesmo trace_id
```

Por que à mão e não `@opentelemetry/instrumentation-amqplib`: com o outbox, quem publica é o **relay**, num loop sem relação com a requisição. A instrumentação automática usaria o contexto ativo na hora do publish (nenhum) e o trace quebraria ali. Aqui o pai do span de publicação é o `traceparent` **gravado no outbox**.

- O `DrizzleOutboxRepository.add` grava o `traceparent` do contexto ativo sozinho; o caso de uso não precisa passar nada (headers explícitos ganham).
- Cada nova tentativa (retry) vira um span CONSUMER irmão no mesmo trace, com `messaging.rabbitmq.retry_count`.
- O span CONSUMER leva `messaging.outcome`: `ack`, `retry`, `dead_letter` ou `unsettled` (canal caiu antes do ack/nack).
- Headers AMQP que chegam como `Buffer` (outra stack publicou) também são lidos.

## 4. Métricas (RED)

| Métrica (no Prometheus) | Atributos úteis | Para quê |
| --- | --- | --- |
| `http_server_request_duration_seconds` | `http_route`, `http_request_method`, `http_response_status_code` | RED por endpoint e SLO de latência (ex.: checkout p99 < 500 ms) |
| `messaging_process_duration_seconds` | `messaging_destination_name` (fila), `messaging_outcome`, `error_type` | RED por consumer |
| `db_client_operation_duration_seconds` | `db_operation_name`, `db_collection_name` | Latência das queries |
| `db_client_connection_count` / `_max` / `_pending_requests` | `db_client_connection_state` (`idle`, `used`) | Pool de conexões: saturação sob carga (k6) |
| `nodejs_eventloop_*`, `v8js_*` | | Saúde do processo; comparar stacks no k6 |

Exemplos de PromQL:

```promql
# Taxa por rota
sum by (http_route) (rate(http_server_request_duration_seconds_count{service_name="api"}[5m]))

# Erros 5xx por rota
sum by (http_route) (rate(http_server_request_duration_seconds_count{service_name="api", http_response_status_code=~"5.."}[5m]))

# p99 por rota
histogram_quantile(0.99, sum by (le, http_route) (rate(http_server_request_duration_seconds_bucket{service_name="api"}[5m])))

# Mensagens por fila e desfecho (ack / retry / dead_letter)
sum by (messaging_destination_name, messaging_outcome) (rate(messaging_process_duration_seconds_count[5m]))
```

Requisição sem rota (404 de URL inexistente) não tem `http_route`: é o esperado.

## 5. Onde ver no Grafana (`http://localhost:3001`)

| Quero ver | Onde |
| --- | --- |
| Um trace | Explore → Tempo → Search, `service.name = api` (ou cole o `trace_id` de um log) |
| Logs de um trace | Explore → Loki: `{service_name="api"} \| trace_id="<id>"` |
| Métricas | Explore → Prometheus, com as queries acima |

O `service.name` é `api` (HTTP) e `api-worker` (relay, consumers, retenção) em todas as stacks (uma de pé por vez); um trace de checkout passa pelos dois, ligado pelo `traceparent` gravado no outbox. No Tempo, Node, Python e Go se separam pelo atributo de resource `telemetry.sdk.language`. Nas métricas ele **não** vira label (o otel-lgtm promove só `service_*`, `deployment_environment_name` e `host_name`): para comparar as stacks no k6, compare janelas de tempo, ou faça cada stack mandar `OTEL_RESOURCE_ATTRIBUTES` com um atributo próprio quando isso for necessário.

## 6. Testes

- `trace-context.spec.ts` e `messaging/messaging-telemetry.spec.ts` sobem um SDK mínimo em memória (`InMemorySpanExporter`, propagador W3C) e conferem pai/filho, headers e atributos.
- Nos demais testes não há SDK registrado: a API do OpenTelemetry vira no-op (spans vazios, `inject` sem headers). Nada a configurar.

## Pendências

- **Métricas de negócio** (pedidos/min, taxa de recusa, tempo até entrega) entram com o checkout e os consumers de status, atrás de uma porta em `application/ports`.
- **Profundidade das filas**: vem do RabbitMQ (plugin `rabbitmq_prometheus`), não da api.
- **Dashboards, alertas e SLOs** no Grafana.
