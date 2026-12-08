CREATE TABLE IF NOT EXISTS categories (
  id        uuid PRIMARY KEY,
  name      text NOT NULL CHECK (btrim(name) <> ''),
  slug      text NOT NULL CHECK (length(slug) <= 100 AND slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  -- RESTRICT: apagar uma categoria com filhas é erro, não cascata silenciosa.
  parent_id uuid REFERENCES categories (id) ON DELETE RESTRICT,
  CONSTRAINT categories_slug_key UNIQUE (slug),
  -- Ciclos longos (A → B → A) são barrados pelo CategoryHierarchyService.
  CONSTRAINT categories_not_own_parent CHECK (parent_id <> id)
);

CREATE INDEX IF NOT EXISTS categories_parent_id_idx ON categories (parent_id); -- findChildren

CREATE TABLE IF NOT EXISTS products (
  id          uuid        PRIMARY KEY,
  -- RESTRICT: categoria com produtos não é apagada (mova os produtos antes).
  category_id uuid        NOT NULL REFERENCES categories (id) ON DELETE RESTRICT,
  sku         text        NOT NULL CHECK (sku ~ '^[A-Z0-9-]{3,32}$'),
  name        text        NOT NULL CHECK (btrim(name) <> ''),
  description text        NOT NULL DEFAULT '',
  price_cents bigint      NOT NULL CHECK (price_cents >= 0),
  active      boolean     NOT NULL DEFAULT true, -- inativo: fora de venda, mas mantém o histórico
  created_at  timestamptz NOT NULL,
  updated_at  timestamptz NOT NULL,
  CONSTRAINT products_sku_key UNIQUE (sku)
);

CREATE INDEX IF NOT EXISTS products_category_id_idx ON products (category_id); -- listagem por categoria

---- create above / drop below ----

-- Os índices caem junto com as tabelas.
DROP TABLE IF EXISTS products;
DROP TABLE IF EXISTS categories;
