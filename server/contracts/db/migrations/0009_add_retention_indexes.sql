-- Índices da limpeza periódica (retenção) das tabelas técnicas de mensageria.
-- A rotina apaga em lotes: DELETE ... WHERE id IN (SELECT ... WHERE <data> < :corte LIMIT n).
-- Sem índice na data, cada lote leria a tabela inteira.
-- (idempotency_keys já nasceu com o índice em created_at, na 0008.)

-- Outbox: só as já publicadas são apagadas (as pendentes nunca). Parcial, como o das pendentes.
CREATE INDEX IF NOT EXISTS outbox_messages_published_at_idx
  ON outbox_messages (published_at)
  WHERE published_at IS NOT NULL;

-- Inbox: por data de processamento.
CREATE INDEX IF NOT EXISTS inbox_messages_processed_at_idx
  ON inbox_messages (processed_at);

---- create above / drop below ----

-- As tabelas continuam: os índices desta migration saem à mão.
DROP INDEX IF EXISTS inbox_messages_processed_at_idx;
DROP INDEX IF EXISTS outbox_messages_published_at_idx;
