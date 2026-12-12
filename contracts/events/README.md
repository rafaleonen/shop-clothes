# Eventos (RabbitMQ)

Contrato de mensageria entre as stacks. Node, Python e Go publicam e consomem com os mesmos nomes e o mesmo formato. Implementação de referência: `server-node/apps/api/src/infrastructure/messaging/`.

## Exchanges

| Exchange     | Tipo   | Uso                                                       |
| ------------ | ------ | --------------------------------------------------------- |
| `orders`     | topic  | Todos os eventos de pedido. A routing key é o nome do evento. **Só a api publica aqui.** |
| `delivery`   | topic  | Fatos da entrega, publicados pelo delivery (`delivery.*`). A api os transforma em `order.*`. |
| `orders.dlx` | direct | Dead-letter: recebe o que foi rejeitado e entrega na `.dlq` da fila. |

Exchanges, filas e mensagens são duráveis/persistentes.

## Routing keys (eventos)

`order.created`, `order.paid`, `order.payment_failed`, `order.shipped`, `order.delivered`, `order.delivery_failed`, `order.refunded`.

O payload de cada um é o `payload` do evento de domínio em `server-node/apps/api/src/domain/events/order.events.ts` (datas em ISO 8601, dinheiro em centavos).

**Um dono por evento.** Os `order.*` só saem da api, pelo outbox, quando o agregado `Order` muda de status (cada transição gera o seu evento de domínio). Payment e delivery não publicam `order.*`:

- o **payment** responde por HTTP: o worker da api pede a cobrança (ou o estorno), e o resultado chega por webhook (`POST /webhooks/payments` da api), que aplica `PAID` / `PAYMENT_FAILED` (ou `REFUNDED`) e publica o `order.*` correspondente;
- o **envio** é um comando do painel (`POST /orders/{id}/ship`, token `admin`): a api aplica `SHIPPED` e publica `order.shipped`;
- o **delivery** ouve o `order.shipped`, agenda a entrega e publica os próprios fatos (`delivery.delivered`) no exchange `delivery`; o worker da api consome, aplica a transição e publica o `order.*`.

Assim notifications, best-sellers e o SSE ouvem um fluxo só (`order.*`), sempre coerente com o que está gravado no banco, e o mesmo fato nunca sai duas vezes por dois serviços.

## Routing keys do delivery (exchange `delivery`)

| Routing key          | Payload                              | Na api vira |
| -------------------- | ------------------------------------ | ----------- |
| `delivery.delivered` | `{ deliveredAt }`                    | `DELIVERED` → `order.delivered` |
| `delivery.failed`    | `{ reason, failedAt }`               | `DELIVERY_FAILED` → `order.delivery_failed` (dispara o estorno) |

Mesmo formato de mensagem da tabela abaixo; o header `aggregate-id` é o id do pedido. Datas em ISO 8601 (UTC): são a hora do fato e viram a data da transição na api.

Não há `delivery.shipped`: o envio é um fato da api (`order.shipped`), disparado pelo painel. Uma stack que ainda o publique tem a mensagem descartada (a fila `api.delivery-status` não o ouve mais).

- **`message_id` determinístico:** UUID v5 de `{orderId}:delivered` (namespace fixo em `server-node/apps/delivery/src/delivery/fact-ids.ts`). Um `order.shipped` reentregue agenda de novo o mesmo fato com o mesmo id, e a inbox da api descarta a cópia. Assim o delivery é idempotente sem banco.
- **Espera da entrega:** o delivery agenda ao consumir o `order.shipped`, e o `delivery.delivered` sai depois de um atraso sorteado (padrão: 3 a 5 min, de 30 em 30 s). O atraso é uma fila de espera por valor (`delivery.wait.{N}s`, com `x-message-ttl` na fila e DLX para `delivery.deliver`), e não TTL por mensagem numa fila só: o RabbitMQ só expira a mensagem da frente, então uma espera longa seguraria as curtas atrás dela.
- O simulador Node sempre entrega: não emite `delivery.failed`.

## Mensagem

| Campo AMQP             | Conteúdo                                                  |
| ---------------------- | --------------------------------------------------------- |
| `message_id`           | `eventId` (UUID). Chave de idempotência dos consumers (inbox / `SET NX`). |
| `type`                 | Nome do evento (igual à routing key).                     |
| `timestamp`            | Quando o evento aconteceu (segundos Unix).                |
| `content_type`         | `application/json`                                        |
| `delivery_mode`        | `2` (persistente)                                         |
| `app_id`               | Serviço que publicou (`api`, `delivery`).                 |
| header `aggregate-id`  | Id do agregado (o pedido).                                |
| header `traceparent`   | Contexto W3C do trace, para continuar o trace no consumer. |
| header `x-retry-count` | Quantas vezes a mensagem voltou do retry (ausente = primeira entrega). |
| header `x-original-routing-key` | Só nas cópias do retry e do reprocessamento da DLQ: a routing key de publicação. O consumer usa este header, quando existe, no lugar da routing key da entrega (que, depois do retry, é o nome da fila). |
| corpo                  | `payload` do evento em JSON.                              |

Mensagem sem `message_id`, sem `aggregate-id` ou com corpo que não é JSON é inválida: vai para a DLQ sem retry.

## Filas de consumer

Uma fila **por finalidade**, nome `{serviço}.{finalidade}`, cada uma com as suas filas de retry e DLQ:

| Fila                 | Argumentos                                                                   |
| -------------------- | ---------------------------------------------------------------------------- |
| `{fila}`             | `x-dead-letter-exchange: orders.dlx`, `x-dead-letter-routing-key: {fila}.dlq`; ligada a `orders` pelas routing keys que ouve |
| `{fila}.retry`       | `x-dead-letter-exchange: ""`, `x-dead-letter-routing-key: {fila}` (sem TTL na fila) |
| `{fila}.dlq`         | ligada a `orders.dlx` com a chave `{fila}.dlq`                                |

Declarar uma fila que já existe com outros argumentos falha (`PRECONDITION_FAILED`): mudou os argumentos, apague a fila. Redeclarar não apaga uma ligação antiga: quem deixa de ouvir uma routing key a desfaz no setup (`unbind`, que não falha se a ligação não existir). Hoje: `order.paid` em `delivery.schedule` e `delivery.shipped` em `api.delivery-status`.

| Fila               | Ouve         | Dono |
| ------------------ | ------------ | ---- |
| `api.best-sellers` | `order.paid` | api (ranking de mais vendidos no Redis) |
| `api.stock-release` | `order.payment_failed` | api (compensação da saga: libera o estoque reservado) |
| `api.payment` | `order.created` | api (chama `POST /payments`; `PAID` / `PAYMENT_FAILED` chegam pelo webhook) |
| `api.delivery-status` | `delivery.delivered`, `delivery.failed` (exchange `delivery`) | api (aplica `DELIVERED` / `DELIVERY_FAILED`) |
| `api.refund` | `order.delivery_failed` | api (chama `POST /refunds`; `REFUNDED` chega pelo webhook) |
| `delivery.schedule` | `order.shipped` | delivery (agenda a entrega numa `delivery.wait.{N}s`) |
| `delivery.deliver` | — (recebe o que expira nas `delivery.wait.{N}s`, pela exchange padrão) | delivery (publica `delivery.delivered`) |
| `notification.email` | os 7 `order.*` | notification (e-mail ao dono do pedido, via SMTP) |
| `notification.push` | os 7 `order.*` | notification (push no ntfy, tópico `phone-{phone}`) |

`delivery.wait.{N}s` não segue o padrão de retry/DLQ: são filas sem consumer, com `x-message-ttl` = N s e `x-dead-letter-exchange: ""` / `x-dead-letter-routing-key: delivery.deliver`.

A fila `api.delivery-status` se liga à exchange `delivery`; o retry e a DLQ continuam por `orders.dlx`.

**Hora do fato.** A api grava na transição a data do fato, não a do consumo: `deliveredAt` / `failedAt` do payload do delivery e o `processedAt` do gateway, no `occurredAt` do webhook do payment (contrato em `contracts/payment.openapi.yaml`). O envio é fato da api: `shippedAt` é a hora do `POST /orders/{id}/ship`. As três stacks fazem igual.

## Processamento

- Ack manual e `prefetch` (padrão 10).
- **Sucesso:** `ack`.
- **Mensagem inválida:** `nack` sem requeue → `orders.dlx` → `{fila}.dlq`.
- **Erro transitório:** copia a mensagem para `{fila}.retry` com `expiration` (atraso, padrão 5 s), `x-retry-count + 1` e `x-original-routing-key` (a routing key original: a volta para `{fila}` é por dead-letter, que troca a key pelo nome da fila), espera a confirmação do broker e dá `ack` na original. Ao expirar, volta para `{fila}`. Depois de `maxRetries` (padrão 5): `nack` → DLQ.
- **Reprocessar a DLQ:** a cópia vai direto para `{fila}` (exchange padrão), com o mesmo `message_id`, sem `x-retry-count` nem headers `x-death`/`x-first-death-*`/`x-last-death-*`, e com `x-original-routing-key` (do header ou do `x-death` da fila). Na api Node: `pnpm dlq:replay <fila>`.
- Entrega **at-least-once**: todo consumer é idempotente pelo `message_id`.
- Publicação com **publisher confirms**: o relay do outbox só marca `published_at` depois da confirmação.
