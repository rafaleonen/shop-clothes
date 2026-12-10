CREATE TYPE order_status AS ENUM (
    'PENDING',
    'PAID',
    'PAYMENT_FAILED',
    'SHIPPED',
    'DELIVERED',
    'DELIVERY_FAILED',
    'REFUNDED'
);

CREATE TABLE IF NOT EXISTS orders (
  id                 uuid           PRIMARY KEY,
  user_id            uuid           NOT NULL REFERENCES users (id) ON DELETE RESTRICT,
  status             order_status   NOT NULL DEFAULT 'PENDING',
  -- Meio de pagamento escolhido no checkout: só os 4 últimos dígitos (VO CardLast4).
  -- Quais finais existem (0001..0004) é regra do simulador de pagamento, não do banco.
  card_last_4        char(4)        NOT NULL CHECK (card_last_4 ~ '^[0-9]{4}$'),
  -- Derivado dos itens no domínio (Order.total); gravado para listagens e relatórios
  -- sem precisar somar order_items.
  total_cents        bigint         NOT NULL CHECK (total_cents >= 0),
  payment_reference  text,
  refund_reference   text,
  failure_reason     text,       -- motivo da falha de pagamento OU de entrega
  placed_at          timestamptz    NOT NULL,
  paid_at            timestamptz,
  failed_at          timestamptz, -- falha de pagamento
  shipped_at         timestamptz,
  delivered_at       timestamptz,
  delivery_failed_at timestamptz,
  refunded_at        timestamptz,
  version            integer        NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS orders_user_id_placed_at_idx ON orders (user_id, placed_at DESC);

CREATE TABLE IF NOT EXISTS order_items (
  id               uuid    PRIMARY KEY,
  order_id         uuid    NOT NULL REFERENCES orders (id) ON DELETE CASCADE,
  -- RESTRICT: produto com venda não é apagado (desative com products.active = false).
  product_id       uuid    NOT NULL REFERENCES products (id) ON DELETE RESTRICT,
  -- Snapshot no momento da compra: mudar o produto não altera pedidos antigos.
  product_name     text    NOT NULL,
  sku              text    NOT NULL,
  unit_price_cents bigint  NOT NULL CHECK (unit_price_cents >= 0),
  quantity         integer NOT NULL CHECK (quantity BETWEEN 1 AND 1000000), -- Quantity.MAX
  -- OrderLines: sem produto repetido no mesmo pedido.
  CONSTRAINT order_items_order_product_key UNIQUE (order_id, product_id)
);

CREATE TABLE IF NOT EXISTS order_status_history (
  id          bigint       GENERATED ALWAYS AS IDENTITY PRIMARY KEY, -- como stock_movements
  order_id    uuid         NOT NULL REFERENCES orders (id) ON DELETE CASCADE,
  status      order_status NOT NULL,
  reason      text,
  occurred_at timestamptz  NOT NULL
);

CREATE INDEX IF NOT EXISTS order_status_history_order_id_occurred_at_idx
  ON order_status_history (order_id, occurred_at);


---- create above / drop below ----

-- Ordem inversa da criação: order_items tem FK para orders. Os índices caem com as tabelas.
DROP TABLE IF EXISTS order_status_history;
DROP TABLE IF EXISTS order_items;
DROP TABLE IF EXISTS orders;

DROP TYPE IF EXISTS order_status;
