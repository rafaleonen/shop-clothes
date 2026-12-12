-- Busca textual (full-text search) das listagens do painel e da loja, e o número do pedido.
--
-- Cada campo pesquisável ganha uma coluna tsvector GERADA (o Postgres recalcula a cada
-- INSERT/UPDATE; nenhuma stack grava nela) com índice GIN. Uma coluna gerada só enxerga a
-- própria linha: a busca que cruza tabelas (produto + categoria, pedido + cliente) combina os
-- vetores de cada tabela com OR na consulta.
--
-- Configurações:
--   'portuguese': nomes. Minúsculas, sem stopwords ("de", "com") e com radical
--                 ("camisetas" e "camiseta" viram "camiset").
--   'simple':     SKU. Só minúsculas, sem radical: código não é palavra. Hífens e outros
--                 separadores viram espaço antes: o parser leria `CAM-001` como 'cam' e '-001'
--                 (número negativo), e buscar "001" não encontraria.
-- Acentos contam: "calca" não encontra "calça" (faltaria a extensão unaccent).
--
-- As consultas usam to_tsquery com prefixo (`cami:*`), na MESMA configuração da coluna.

-- Número do pedido para pessoas (o id continua sendo o uuid). Sequencial, atribuído pelo
-- banco no INSERT; pedidos já existentes recebem números na ordem física da tabela.
ALTER TABLE orders
  ADD COLUMN IF NOT EXISTS number bigint NOT NULL GENERATED ALWAYS AS IDENTITY
    CONSTRAINT orders_number_key UNIQUE;

ALTER TABLE products
  ADD COLUMN IF NOT EXISTS name_search tsvector
    GENERATED ALWAYS AS (to_tsvector('portuguese', name)) STORED,
  ADD COLUMN IF NOT EXISTS sku_search tsvector
    GENERATED ALWAYS AS (
      to_tsvector('simple', regexp_replace(sku, '[^[:alnum:]]+', ' ', 'g'))
    ) STORED;

CREATE INDEX IF NOT EXISTS products_name_search_idx ON products USING GIN (name_search);
CREATE INDEX IF NOT EXISTS products_sku_search_idx ON products USING GIN (sku_search);

ALTER TABLE categories
  ADD COLUMN IF NOT EXISTS name_search tsvector
    GENERATED ALWAYS AS (to_tsvector('portuguese', name)) STORED;

CREATE INDEX IF NOT EXISTS categories_name_search_idx ON categories USING GIN (name_search);

ALTER TABLE users
  ADD COLUMN IF NOT EXISTS name_search tsvector
    GENERATED ALWAYS AS (to_tsvector('portuguese', name)) STORED;

CREATE INDEX IF NOT EXISTS users_name_search_idx ON users USING GIN (name_search);

---- create above / drop below ----

-- Índices e a constraint caem junto com as colunas.
ALTER TABLE users DROP COLUMN IF EXISTS name_search;
ALTER TABLE categories DROP COLUMN IF EXISTS name_search;
ALTER TABLE products DROP COLUMN IF EXISTS sku_search, DROP COLUMN IF EXISTS name_search;
ALTER TABLE orders DROP COLUMN IF EXISTS number;
