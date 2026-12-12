-- Idempotency-Key das requisições HTTP que criam algo (ex.: POST /orders).
-- O caso de uso grava a chave na MESMA transação do efeito, com INSERT ... ON CONFLICT DO NOTHING:
-- uma requisição repetida com a mesma chave não repete o efeito e recebe o recurso já criado
-- (`resource_id`). Duas requisições simultâneas com a mesma chave: a segunda espera no índice
-- até a primeira terminar (commit → devolve o que ela criou; rollback → segue normalmente).
CREATE TABLE IF NOT EXISTS idempotency_keys (
  user_id             uuid        NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  scope               text        NOT NULL, -- a operação ("place_order"): a mesma chave vale por operação
  key                 text        NOT NULL CHECK (char_length(key) BETWEEN 1 AND 255),
  request_fingerprint text        NOT NULL, -- o que identifica a requisição: mesma chave, outro pedido → 422
  resource_id         text        NOT NULL, -- o que a primeira requisição criou (id do pedido)
  created_at          timestamptz NOT NULL,
  PRIMARY KEY (user_id, scope, key)
);

-- Limpeza periódica das chaves antigas (a janela em que um cliente ainda repete a requisição).
CREATE INDEX IF NOT EXISTS idempotency_keys_created_at_idx ON idempotency_keys (created_at);

---- create above / drop below ----

-- O índice cai junto com a tabela.
DROP TABLE IF EXISTS idempotency_keys;
