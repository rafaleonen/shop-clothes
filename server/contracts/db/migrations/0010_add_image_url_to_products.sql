-- Imagem do produto: URL pública do objeto no storage (S3; no dev, o LocalStack).
-- Nula: produto sem imagem (os já existentes e os criados sem upload).
-- O CHECK só barra o que claramente não é URL; o formato completo é do VO ImageUrl.
ALTER TABLE products
  ADD COLUMN IF NOT EXISTS image_url text
    CONSTRAINT products_image_url_check
    CHECK (image_url ~ '^https?://' AND length(image_url) <= 2048);

---- create above / drop below ----

-- A constraint cai junto com a coluna.
ALTER TABLE products DROP COLUMN IF EXISTS image_url;
