-- Tabelas técnicas de mensageria (não são domínio).

-- Transactional outbox: gravada na MESMA transação do agregado que gerou o evento.
-- Um relay lê as pendentes com FOR UPDATE SKIP LOCKED, publica no RabbitMQ com
-- confirm e marca published_at. Garantia: at-least-once.
CREATE TABLE IF NOT EXISTS outbox_messages (
  id             uuid        PRIMARY KEY,          -- eventId: vira o messageId no RabbitMQ
  aggregate_type text        NOT NULL,             -- 'order'
  aggregate_id   uuid        NOT NULL,
  type           text        NOT NULL,             -- routing key: 'order.paid'
  payload        jsonb       NOT NULL,
  headers        jsonb       NOT NULL DEFAULT '{}', -- traceparent (propagação do trace)
  created_at     timestamptz NOT NULL DEFAULT now(),
  published_at   timestamptz
);

-- O relay só olha as pendentes, em ordem: índice parcial fica pequeno
-- (as publicadas, que são quase todas, não entram nele).
CREATE INDEX IF NOT EXISTS outbox_messages_pending_idx
  ON outbox_messages (created_at)
  WHERE published_at IS NULL;

-- Inbox: idempotência dos consumers que escrevem no banco.
-- INSERT ... ON CONFLICT DO NOTHING na mesma transação do efeito de negócio;
-- se não inseriu, a mensagem é duplicata: só dá ack.
CREATE TABLE IF NOT EXISTS inbox_messages (
  message_id   uuid        NOT NULL,
  consumer     text        NOT NULL, -- a mesma mensagem é processada uma vez POR consumer
  processed_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (message_id, consumer)
);

---- create above / drop below ----

-- Os índices caem junto com as tabelas.
DROP TABLE IF EXISTS inbox_messages;
DROP TABLE IF EXISTS outbox_messages;
