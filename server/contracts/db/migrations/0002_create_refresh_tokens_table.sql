CREATE TABLE IF NOT EXISTS refresh_tokens (
  id         uuid        PRIMARY KEY,
  user_id    uuid        NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  token_hash text        NOT NULL,   -- só o hash; o token em si fica com o cliente
  family_id  uuid        NOT NULL,   -- todos os tokens nascidos do mesmo login
  created_at timestamptz NOT NULL,
  expires_at timestamptz NOT NULL CHECK (expires_at > created_at),
  revoked_at timestamptz,
  CONSTRAINT refresh_tokens_token_hash_key UNIQUE (token_hash)
);

CREATE INDEX IF NOT EXISTS refresh_tokens_family_id_idx ON refresh_tokens (family_id); -- revokeFamily
CREATE INDEX IF NOT EXISTS refresh_tokens_user_id_idx ON refresh_tokens (user_id);

---- create above / drop below ----

-- Os índices caem junto com a tabela.
DROP TABLE IF EXISTS refresh_tokens;
