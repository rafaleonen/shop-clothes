-- Dados de desenvolvimento. SQL puro: vale para as três stacks e não depende de ORM.
-- Pode rodar quantas vezes quiser: apaga tudo e recria.
--
-- Rodar (com o compose de pé):
--   docker compose -p ecommerce -f infra/compose.base.yml run --rm seed
--
-- Ids FIXOS (UUID v7 válidos) de propósito: testes e2e e scripts k6 podem
-- referenciar um produto ou usuário conhecido sem consultar o banco antes.
--
-- Todos os usuários têm a senha "senha123" (hash argon2id com os mesmos
-- parâmetros do Argon2Hasher: m=19456, t=2, p=1).

\set ON_ERROR_STOP on

BEGIN;

TRUNCATE
  inbox_messages, outbox_messages,
  stock_movements, order_items, orders, stock,
  products, categories, refresh_tokens, users
RESTART IDENTITY CASCADE;

-- ---------------------------------------------------------------------------
-- Usuários. O telefone (só dígitos) define o tópico do ntfy: phone-{phone}.
-- ---------------------------------------------------------------------------
-- Carlos é ADMIN; os demais são CUSTOMER.
INSERT INTO users (id, name, email, role, password_hash, phone, created_at, updated_at) VALUES
  ('0193a000-0000-7000-8000-000000000001', 'Ana',    'ana@shop.local', 'CUSTOMER',
   '$argon2id$v=19$m=19456,t=2,p=1$r73L2m7lnrHJ+ssFvrU+Dw$dZb3AldieBrYDhxkTdrXQwPU4P82+TS0r1OJeVK7Ais',
   '5511900000001', now(), now()),
  ('0193a000-0000-7000-8000-000000000002', 'Bruno',  'bruno@shop.local', 'CUSTOMER',
   '$argon2id$v=19$m=19456,t=2,p=1$3NX71zmEppZsjOEgw19Urw$7PeUWiRr5TAzwkhpQCoqrLwoRvSmo07AzP4/aPICW+Q',
   '5511900000002', now(), now()),
  ('0193a000-0000-7000-8000-000000000003', 'Maria',  'maria@shop.local', 'CUSTOMER',
   '$argon2id$v=19$m=19456,t=2,p=1$O+a6Cmp16TEtIJkcuS1qWQ$Y5xJOLfV3Zue/SCGfuQjT8F/hGm21v2sfQ2IzTpEY7w',
   '5511900000003', now(), now()),
  ('0193a000-0000-7000-8000-000000000004', 'Carlos', 'carlos@shop.local', 'ADMIN',
   '$argon2id$v=19$m=19456,t=2,p=1$gwLXOuE0vTnhI/CiIuSzmw$henzWDalFpoTdXzUkTdv/NzSU6/HvQFkxwe5kkIzdzo',
   '5511900000004', now(), now());

-- ---------------------------------------------------------------------------
-- Categorias e produtos: os mesmos de web/src/shared/data/catalog.ts.
-- Imagens ficam mockadas no frontend. O SKU é o id do catálogo em maiúsculas
-- (camiseta-oversized-pulse → CAMISETA-OVERSIZED-PULSE): o web acha a imagem
-- com `${sku.toLowerCase()}.webp`.
-- `colors` do catálogo não entra: o domínio não tem variações (tamanho/cor).
-- ---------------------------------------------------------------------------
INSERT INTO categories (id, name, slug, parent_id) VALUES
  ('0193a000-0002-7000-8000-000000000001', 'Camisetas', 'camisetas', NULL),
  ('0193a000-0002-7000-8000-000000000002', 'Calças',    'calcas',    NULL),
  ('0193a000-0002-7000-8000-000000000003', 'Tênis',     'tenis',     NULL);

-- A coluna on_hand da tabela temporária vira o estoque inicial.
CREATE TEMP TABLE seed_products (
  id          uuid,
  category    text, -- slug da categoria
  sku         text,
  name        text,
  price_cents bigint,
  on_hand     integer,
  description text  -- até 150 caracteres
) ON COMMIT DROP;

INSERT INTO seed_products VALUES
  ('0193a000-0001-7000-8000-000000000001', 'camisetas', 'CAMISETA-OVERSIZED-PULSE', 'Camiseta Oversized Pulse', 14900, 25,
   'Lorem ipsum dolor sit amet, consectetur adipiscing elit. Sed do eiusmod tempor incididunt ut labore et dolore magna aliqua.'),
  ('0193a000-0001-7000-8000-000000000002', 'calcas',    'CALCA-CARGO-ORBIT',        'Calça Cargo Orbit',        32900, 12,
   'Ut enim ad minim veniam, quis nostrud exercitation ullamco laboris nisi ut aliquip ex ea commodo consequat.'),
  ('0193a000-0001-7000-8000-000000000003', 'tenis',     'TENIS-VOLT-RUNNER',        'Tênis Volt Runner',        69900,  8,
   'Duis aute irure dolor in reprehenderit in voluptate velit esse cillum dolore eu fugiat nulla pariatur.'),
  ('0193a000-0001-7000-8000-000000000004', 'camisetas', 'CAMISETA-NEON-GRID',       'Camiseta Neon Grid',       16900, 20,
   'Excepteur sint occaecat cupidatat non proident, sunt in culpa qui officia deserunt mollit anim id est laborum.'),
  ('0193a000-0001-7000-8000-000000000005', 'calcas',    'CALCA-JOGGER-DRIFT',       'Calça Jogger Drift',       27900, 15,
   'Lorem ipsum dolor sit amet, consectetur adipiscing elit. Sed do eiusmod tempor incididunt ut labore et dolore magna aliqua.'),
  ('0193a000-0001-7000-8000-000000000006', 'tenis',     'TENIS-NIGHT-COURT',        'Tênis Night Court',        79900,  5,
   'Ut enim ad minim veniam, quis nostrud exercitation ullamco laboris nisi ut aliquip ex ea commodo consequat.'),
  ('0193a000-0001-7000-8000-000000000007', 'camisetas', 'CAMISETA-ESSENTIAL',       'Camiseta Essential',       11900, 40,
   'Duis aute irure dolor in reprehenderit in voluptate velit esse cillum dolore eu fugiat nulla pariatur.'),
  -- Sem estoque de propósito: para testar "produto esgotado" no checkout.
  ('0193a000-0001-7000-8000-000000000008', 'tenis',     'TENIS-HALO-LOW',           'Tênis Halo Low',           58900,  0,
   'Excepteur sint occaecat cupidatat non proident, sunt in culpa qui officia deserunt mollit anim id est laborum.');

INSERT INTO products (id, category_id, sku, name, description, price_cents, active, created_at, updated_at)
SELECT sp.id, c.id, sp.sku, sp.name, sp.description, sp.price_cents, true, now(), now()
FROM seed_products sp
JOIN categories c ON c.slug = sp.category;

INSERT INTO stock (product_id, on_hand, reserved, version)
SELECT id, on_hand, 0, 0
FROM seed_products;

-- Cada entrada de estoque vira um movimento ADJUST (o mesmo que StockItem.restock grava).
-- Produto com estoque zero (o Tênis Halo Low) não gera movimento.
INSERT INTO stock_movements (product_id, type, quantity, order_id, occurred_at)
SELECT id, 'ADJUST', on_hand, NULL, now()
FROM seed_products
WHERE on_hand > 0;

COMMIT;

\echo 'Seed concluído'
