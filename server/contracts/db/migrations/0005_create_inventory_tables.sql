CREATE TABLE IF NOT EXISTS stock (
  product_id uuid    PRIMARY KEY REFERENCES products (id) ON DELETE RESTRICT,
  on_hand    integer NOT NULL CHECK (on_hand >= 0),  -- físico no armazém
  reserved   integer NOT NULL CHECK (reserved >= 0), -- separado para pedidos não pagos
  version    integer NOT NULL DEFAULT 0,
  -- Invariante do agregado. Também protege a estratégia
  -- UPDATE stock SET reserved = reserved + $qty WHERE ... (falha em vez de vender demais).
  CONSTRAINT stock_reserved_le_on_hand CHECK (reserved <= on_hand)
);

CREATE TYPE stock_movement_type AS ENUM (
    'RESERVE',
    'RELEASE',
    'COMMIT',
    'ADJUST'
);

CREATE TABLE IF NOT EXISTS stock_movements (
  id          bigint                GENERATED ALWAYS AS IDENTITY PRIMARY KEY, -- gerado pelo banco
  product_id  uuid                  NOT NULL REFERENCES stock (product_id) ON DELETE RESTRICT,
  type        stock_movement_type   NOT NULL,
  -- Positivo; só ADJUST pode ser negativo (entrada > 0, baixa manual < 0).
  quantity    integer               NOT NULL CHECK (quantity <> 0 AND (quantity > 0 OR type = 'ADJUST')),
  order_id    uuid                  REFERENCES orders (id) ON DELETE RESTRICT,
  occurred_at timestamptz           NOT NULL,
  -- Movimento de pedido sempre tem pedido; ADJUST nunca tem.
  CONSTRAINT stock_movements_order_matches_type
    CHECK ((type = 'ADJUST') = (order_id IS NULL)),
  -- Compensação idempotente: liberar duas vezes a reserva do mesmo pedido viola esta chave.
  -- (ADJUST tem order_id NULL, e NULLs não colidem: vários ajustes são permitidos.)
  CONSTRAINT stock_movements_order_product_type_key UNIQUE (order_id, product_id, type)
);

CREATE INDEX IF NOT EXISTS stock_movements_product_id_idx ON stock_movements (product_id, occurred_at);

---- create above / drop below ----

-- Os índices caem junto com as tabelas.
DROP TABLE IF EXISTS stock_movements;
DROP TABLE IF EXISTS stock;

DROP TYPE IF EXISTS stock_movement_type;
