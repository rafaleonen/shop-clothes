# Eventos (RabbitMQ)

Contrato de mensageria entre as stacks. Node, Python e Go publicam e consomem com os mesmos nomes e o mesmo formato. Implementação de referência: `server-node/apps/api/src/infrastructure/messaging/`.

## Exchanges

| Exchange     | Tipo   | Uso                                                       |
| ------------ | ------ | --------------------------------------------------------- |
| `orders`     | topic  | Todos os eventos de pedido. A routing key é o nome do evento. |
| `orders.dlx` | direct | Dead-letter: recebe o que foi rejeitado e entrega na `.dlq` da fila. |

Exchanges, filas e mensagens são duráveis/persistentes.

## Routing keys (eventos)

`order.created`, `order.paid`, `order.payment_failed`, `order.shipped`, `order.delivered`, `order.delivery_failed`, `order.refunded`.

O payload de cada um é o `payload` do evento de domínio em `server-node/apps/api/src/domain/events/order.events.ts` (datas em ISO 8601, dinheiro em centavos).

## Mensagem

| Campo AMQP             | Conteúdo                                                  |
| ---------------------- | --------------------------------------------------------- |
| `message_id`           | `eventId` (UUID). Chave de idempotência dos consumers (inbox / `SET NX`). |
| `type`                 | Nome do evento (igual à routing key).                     |
| `timestamp`            | Quando o evento aconteceu (segundos Unix).                |
| `content_type`         | `application/json`                                        |
| `delivery_mode`        | `2` (persistente)                                         |
| `app_id`               | Serviço que publicou (`api`, `workers`...).               |
| header `aggregate-id`  | Id do agregado (o pedido).                                |
| header `traceparent`   | Contexto W3C do trace, para continuar o trace no consumer. |
| header `x-retry-count` | Quantas vezes a mensagem voltou do retry (ausente = primeira entrega). |
| corpo                  | `payload` do evento em JSON.                              |

Mensagem sem `message_id`, sem `aggregate-id` ou com corpo que não é JSON é inválida: vai para a DLQ sem retry.

## Filas de consumer

Uma fila **por finalidade**, nome `{serviço}.{finalidade}`, cada uma com as suas filas de retry e DLQ:

| Fila                 | Argumentos                                                                   |
| -------------------- | ---------------------------------------------------------------------------- |
| `{fila}`             | `x-dead-letter-exchange: orders.dlx`, `x-dead-letter-routing-key: {fila}.dlq`; ligada a `orders` pelas routing keys que ouve |
| `{fila}.retry`       | `x-dead-letter-exchange: ""`, `x-dead-letter-routing-key: {fila}` (sem TTL na fila) |
| `{fila}.dlq`         | ligada a `orders.dlx` com a chave `{fila}.dlq`                                |

Declarar uma fila que já existe com outros argumentos falha (`PRECONDITION_FAILED`): mudou os argumentos, apague a fila.

| Fila               | Ouve         | Dono |
| ------------------ | ------------ | ---- |
| `api.best-sellers` | `order.paid` | api (ranking de mais vendidos no Redis) |
| `api.stock-release` | `order.payment_failed` | api (compensação da saga: libera o estoque reservado) |

## Processamento

- Ack manual e `prefetch` (padrão 10).
- **Sucesso:** `ack`.
- **Mensagem inválida:** `nack` sem requeue → `orders.dlx` → `{fila}.dlq`.
- **Erro transitório:** copia a mensagem para `{fila}.retry` com `expiration` (atraso, padrão 5 s) e `x-retry-count + 1`, espera a confirmação do broker e dá `ack` na original. Ao expirar, volta para `{fila}`. Depois de `maxRetries` (padrão 5): `nack` → DLQ.
- Entrega **at-least-once**: todo consumer é idempotente pelo `message_id`.
- Publicação com **publisher confirms**: o relay do outbox só marca `published_at` depois da confirmação.
