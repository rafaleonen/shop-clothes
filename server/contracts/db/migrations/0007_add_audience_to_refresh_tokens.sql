-- Onde a sessão vale: a loja (STORE) ou o painel (ADMIN). O refresh precisa saber qual access
-- token emitir na rotação, e o de ADMIN só sai se o usuário ainda tiver o papel ADMIN.
CREATE TYPE token_audience AS ENUM ('STORE', 'ADMIN');

-- O DEFAULT só preenche as linhas que já existem (sessões abertas antes desta migration eram
-- da loja); depois sai, para toda sessão nova declarar a audience.
ALTER TABLE refresh_tokens ADD COLUMN audience token_audience NOT NULL DEFAULT 'STORE';
ALTER TABLE refresh_tokens ALTER COLUMN audience DROP DEFAULT;

---- create above / drop below ----

ALTER TABLE refresh_tokens DROP COLUMN IF EXISTS audience;
DROP TYPE IF EXISTS token_audience;
