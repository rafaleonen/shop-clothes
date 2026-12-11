import {
  pgTable,
  index,
  uuid,
  text,
  jsonb,
  timestamp,
  unique,
  check,
  foreignKey,
  bigint,
  boolean,
  char,
  integer,
  primaryKey,
  pgEnum,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { tsvector } from "./custom-types";

export const orderStatus = pgEnum("order_status", [
  "PENDING",
  "PAID",
  "PAYMENT_FAILED",
  "SHIPPED",
  "DELIVERED",
  "DELIVERY_FAILED",
  "REFUNDED",
]);
export const stockMovementType = pgEnum("stock_movement_type", [
  "RESERVE",
  "RELEASE",
  "COMMIT",
  "ADJUST",
]);
export const tokenAudience = pgEnum("token_audience", ["STORE", "ADMIN"]);
export const userRole = pgEnum("user_role", ["CUSTOMER", "ADMIN"]);

export const outboxMessages = pgTable(
  "outbox_messages",
  {
    id: uuid().primaryKey().notNull(),
    aggregateType: text("aggregate_type").notNull(),
    aggregateId: uuid("aggregate_id").notNull(),
    type: text().notNull(),
    payload: jsonb().notNull(),
    headers: jsonb().default({}).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "string" })
      .defaultNow()
      .notNull(),
    publishedAt: timestamp("published_at", {
      withTimezone: true,
      mode: "string",
    }),
  },
  (table) => [
    index("outbox_messages_pending_idx")
      .using("btree", table.createdAt.asc().nullsLast().op("timestamptz_ops"))
      .where(sql`(published_at IS NULL)`),
    index("outbox_messages_published_at_idx")
      .using("btree", table.publishedAt.asc().nullsLast().op("timestamptz_ops"))
      .where(sql`(published_at IS NOT NULL)`),
  ],
);

export const users = pgTable(
  "users",
  {
    id: uuid().primaryKey().notNull(),
    name: text().notNull(),
    email: text().notNull(),
    role: userRole().default("CUSTOMER").notNull(),
    passwordHash: text("password_hash").notNull(),
    phone: text(),
    createdAt: timestamp("created_at", {
      withTimezone: true,
      mode: "string",
    }).notNull(),
    updatedAt: timestamp("updated_at", {
      withTimezone: true,
      mode: "string",
    }).notNull(),
    nameSearch: tsvector("name_search").generatedAlwaysAs(
      sql`to_tsvector('portuguese'::regconfig, name)`,
    ),
  },
  (table) => [
    index("users_name_search_idx").using(
      "gin",
      table.nameSearch.asc().nullsLast().op("tsvector_ops"),
    ),
    unique("users_email_key").on(table.email),
    check("users_name_check", sql`btrim(name) <> ''::text`),
    check(
      "users_email_check",
      sql`(length(email) <= 255) AND (email = lower(email))`,
    ),
    check("users_phone_check", sql`phone ~ '^[0-9]{10,13}$'::text`),
  ],
);

export const refreshTokens = pgTable(
  "refresh_tokens",
  {
    id: uuid().primaryKey().notNull(),
    userId: uuid("user_id").notNull(),
    tokenHash: text("token_hash").notNull(),
    familyId: uuid("family_id").notNull(),
    createdAt: timestamp("created_at", {
      withTimezone: true,
      mode: "string",
    }).notNull(),
    expiresAt: timestamp("expires_at", {
      withTimezone: true,
      mode: "string",
    }).notNull(),
    revokedAt: timestamp("revoked_at", { withTimezone: true, mode: "string" }),
    audience: tokenAudience().notNull(),
  },
  (table) => [
    index("refresh_tokens_family_id_idx").using(
      "btree",
      table.familyId.asc().nullsLast().op("uuid_ops"),
    ),
    index("refresh_tokens_user_id_idx").using(
      "btree",
      table.userId.asc().nullsLast().op("uuid_ops"),
    ),
    foreignKey({
      columns: [table.userId],
      foreignColumns: [users.id],
      name: "refresh_tokens_user_id_fkey",
    }).onDelete("cascade"),
    unique("refresh_tokens_token_hash_key").on(table.tokenHash),
    check("refresh_tokens_check", sql`expires_at > created_at`),
  ],
);

export const categories = pgTable(
  "categories",
  {
    id: uuid().primaryKey().notNull(),
    name: text().notNull(),
    slug: text().notNull(),
    parentId: uuid("parent_id"),
    nameSearch: tsvector("name_search").generatedAlwaysAs(
      sql`to_tsvector('portuguese'::regconfig, name)`,
    ),
  },
  (table) => [
    index("categories_name_search_idx").using(
      "gin",
      table.nameSearch.asc().nullsLast().op("tsvector_ops"),
    ),
    index("categories_parent_id_idx").using(
      "btree",
      table.parentId.asc().nullsLast().op("uuid_ops"),
    ),
    foreignKey({
      columns: [table.parentId],
      foreignColumns: [table.id],
      name: "categories_parent_id_fkey",
    }).onDelete("restrict"),
    unique("categories_slug_key").on(table.slug),
    check("categories_name_check", sql`btrim(name) <> ''::text`),
    check(
      "categories_slug_check",
      sql`(length(slug) <= 100) AND (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'::text)`,
    ),
    check("categories_not_own_parent", sql`parent_id <> id`),
  ],
);

export const products = pgTable(
  "products",
  {
    id: uuid().primaryKey().notNull(),
    categoryId: uuid("category_id").notNull(),
    sku: text().notNull(),
    name: text().notNull(),
    description: text().default("").notNull(),
    // You can use { mode: "bigint" } if numbers are exceeding js number limitations
    priceCents: bigint("price_cents", { mode: "number" }).notNull(),
    active: boolean().default(true).notNull(),
    createdAt: timestamp("created_at", {
      withTimezone: true,
      mode: "string",
    }).notNull(),
    updatedAt: timestamp("updated_at", {
      withTimezone: true,
      mode: "string",
    }).notNull(),
    imageUrl: text("image_url"),
    nameSearch: tsvector("name_search").generatedAlwaysAs(
      sql`to_tsvector('portuguese'::regconfig, name)`,
    ),
    skuSearch: tsvector("sku_search").generatedAlwaysAs(
      sql`to_tsvector('simple'::regconfig, regexp_replace(sku, '[^[:alnum:]]+'::text, ' '::text, 'g'::text))`,
    ),
  },
  (table) => [
    index("products_category_id_idx").using(
      "btree",
      table.categoryId.asc().nullsLast().op("uuid_ops"),
    ),
    index("products_name_search_idx").using(
      "gin",
      table.nameSearch.asc().nullsLast().op("tsvector_ops"),
    ),
    index("products_sku_search_idx").using(
      "gin",
      table.skuSearch.asc().nullsLast().op("tsvector_ops"),
    ),
    foreignKey({
      columns: [table.categoryId],
      foreignColumns: [categories.id],
      name: "products_category_id_fkey",
    }).onDelete("restrict"),
    unique("products_sku_key").on(table.sku),
    check("products_sku_check", sql`sku ~ '^[A-Z0-9-]{3,32}$'::text`),
    check("products_name_check", sql`btrim(name) <> ''::text`),
    check("products_price_cents_check", sql`price_cents >= 0`),
    check(
      "products_image_url_check",
      sql`(image_url ~ '^https?://'::text) AND (length(image_url) <= 2048)`,
    ),
  ],
);

export const orders = pgTable(
  "orders",
  {
    id: uuid().primaryKey().notNull(),
    userId: uuid("user_id").notNull(),
    status: orderStatus().default("PENDING").notNull(),
    cardLast4: char("card_last_4", { length: 4 }).notNull(),
    // You can use { mode: "bigint" } if numbers are exceeding js number limitations
    totalCents: bigint("total_cents", { mode: "number" }).notNull(),
    paymentReference: text("payment_reference"),
    refundReference: text("refund_reference"),
    failureReason: text("failure_reason"),
    placedAt: timestamp("placed_at", {
      withTimezone: true,
      mode: "string",
    }).notNull(),
    paidAt: timestamp("paid_at", { withTimezone: true, mode: "string" }),
    failedAt: timestamp("failed_at", { withTimezone: true, mode: "string" }),
    shippedAt: timestamp("shipped_at", { withTimezone: true, mode: "string" }),
    deliveredAt: timestamp("delivered_at", {
      withTimezone: true,
      mode: "string",
    }),
    deliveryFailedAt: timestamp("delivery_failed_at", {
      withTimezone: true,
      mode: "string",
    }),
    refundedAt: timestamp("refunded_at", {
      withTimezone: true,
      mode: "string",
    }),
    version: integer().default(0).notNull(),
    // You can use { mode: "bigint" } if numbers are exceeding js number limitations
    number: bigint({ mode: "number" }).generatedAlwaysAsIdentity({
      name: "orders_number_seq",
      startWith: 1,
      increment: 1,
      minValue: 1,
      maxValue: Number.MAX_SAFE_INTEGER,
      cache: 1,
    }),
  },
  (table) => [
    index("orders_user_id_placed_at_idx").using(
      "btree",
      table.userId.asc().nullsLast().op("timestamptz_ops"),
      table.placedAt.desc().nullsFirst().op("timestamptz_ops"),
    ),
    foreignKey({
      columns: [table.userId],
      foreignColumns: [users.id],
      name: "orders_user_id_fkey",
    }).onDelete("restrict"),
    unique("orders_number_key").on(table.number),
    check("orders_card_last_4_check", sql`card_last_4 ~ '^[0-9]{4}$'::text`),
    check("orders_total_cents_check", sql`total_cents >= 0`),
  ],
);

export const orderItems = pgTable(
  "order_items",
  {
    id: uuid().primaryKey().notNull(),
    orderId: uuid("order_id").notNull(),
    productId: uuid("product_id").notNull(),
    productName: text("product_name").notNull(),
    sku: text().notNull(),
    // You can use { mode: "bigint" } if numbers are exceeding js number limitations
    unitPriceCents: bigint("unit_price_cents", { mode: "number" }).notNull(),
    quantity: integer().notNull(),
  },
  (table) => [
    foreignKey({
      columns: [table.orderId],
      foreignColumns: [orders.id],
      name: "order_items_order_id_fkey",
    }).onDelete("cascade"),
    foreignKey({
      columns: [table.productId],
      foreignColumns: [products.id],
      name: "order_items_product_id_fkey",
    }).onDelete("restrict"),
    unique("order_items_order_product_key").on(table.orderId, table.productId),
    check("order_items_unit_price_cents_check", sql`unit_price_cents >= 0`),
    check(
      "order_items_quantity_check",
      sql`(quantity >= 1) AND (quantity <= 1000000)`,
    ),
  ],
);

export const orderStatusHistory = pgTable(
  "order_status_history",
  {
    // You can use { mode: "bigint" } if numbers are exceeding js number limitations
    id: bigint({ mode: "number" })
      .primaryKey()
      .generatedAlwaysAsIdentity({
        name: "order_status_history_id_seq",
        startWith: 1,
        increment: 1,
        minValue: 1,
        maxValue: 100_000,
        cache: 1,
      }),
    orderId: uuid("order_id").notNull(),
    status: orderStatus().notNull(),
    reason: text(),
    occurredAt: timestamp("occurred_at", {
      withTimezone: true,
      mode: "string",
    }).notNull(),
  },
  (table) => [
    index("order_status_history_order_id_occurred_at_idx").using(
      "btree",
      table.orderId.asc().nullsLast().op("timestamptz_ops"),
      table.occurredAt.asc().nullsLast().op("timestamptz_ops"),
    ),
    foreignKey({
      columns: [table.orderId],
      foreignColumns: [orders.id],
      name: "order_status_history_order_id_fkey",
    }).onDelete("cascade"),
  ],
);

export const stock = pgTable(
  "stock",
  {
    productId: uuid("product_id").primaryKey().notNull(),
    onHand: integer("on_hand").notNull(),
    reserved: integer().notNull(),
    version: integer().default(0).notNull(),
  },
  (table) => [
    foreignKey({
      columns: [table.productId],
      foreignColumns: [products.id],
      name: "stock_product_id_fkey",
    }).onDelete("restrict"),
    check("stock_on_hand_check", sql`on_hand >= 0`),
    check("stock_reserved_check", sql`reserved >= 0`),
    check("stock_reserved_le_on_hand", sql`reserved <= on_hand`),
  ],
);

export const stockMovements = pgTable(
  "stock_movements",
  {
    // You can use { mode: "bigint" } if numbers are exceeding js number limitations
    id: bigint({ mode: "number" })
      .primaryKey()
      .generatedAlwaysAsIdentity({
        name: "stock_movements_id_seq",
        startWith: 1,
        increment: 1,
        minValue: 1,
        maxValue: 100_000,
        cache: 1,
      }),
    productId: uuid("product_id").notNull(),
    type: stockMovementType().notNull(),
    quantity: integer().notNull(),
    orderId: uuid("order_id"),
    occurredAt: timestamp("occurred_at", {
      withTimezone: true,
      mode: "string",
    }).notNull(),
  },
  (table) => [
    index("stock_movements_product_id_idx").using(
      "btree",
      table.productId.asc().nullsLast().op("timestamptz_ops"),
      table.occurredAt.asc().nullsLast().op("timestamptz_ops"),
    ),
    foreignKey({
      columns: [table.productId],
      foreignColumns: [stock.productId],
      name: "stock_movements_product_id_fkey",
    }).onDelete("restrict"),
    foreignKey({
      columns: [table.orderId],
      foreignColumns: [orders.id],
      name: "stock_movements_order_id_fkey",
    }).onDelete("restrict"),
    unique("stock_movements_order_product_type_key").on(
      table.productId,
      table.type,
      table.orderId,
    ),
    check(
      "stock_movements_check",
      sql`(quantity <> 0) AND ((quantity > 0) OR (type = 'ADJUST'::stock_movement_type))`,
    ),
    check(
      "stock_movements_order_matches_type",
      sql`(type = 'ADJUST'::stock_movement_type) = (order_id IS NULL)`,
    ),
  ],
);

export const inboxMessages = pgTable(
  "inbox_messages",
  {
    messageId: uuid("message_id").notNull(),
    consumer: text().notNull(),
    processedAt: timestamp("processed_at", {
      withTimezone: true,
      mode: "string",
    })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    index("inbox_messages_processed_at_idx").using(
      "btree",
      table.processedAt.asc().nullsLast().op("timestamptz_ops"),
    ),
    primaryKey({
      columns: [table.messageId, table.consumer],
      name: "inbox_messages_pkey",
    }),
  ],
);

export const idempotencyKeys = pgTable(
  "idempotency_keys",
  {
    userId: uuid("user_id").notNull(),
    scope: text().notNull(),
    key: text().notNull(),
    requestFingerprint: text("request_fingerprint").notNull(),
    resourceId: text("resource_id").notNull(),
    createdAt: timestamp("created_at", {
      withTimezone: true,
      mode: "string",
    }).notNull(),
  },
  (table) => [
    index("idempotency_keys_created_at_idx").using(
      "btree",
      table.createdAt.asc().nullsLast().op("timestamptz_ops"),
    ),
    foreignKey({
      columns: [table.userId],
      foreignColumns: [users.id],
      name: "idempotency_keys_user_id_fkey",
    }).onDelete("cascade"),
    primaryKey({
      columns: [table.userId, table.scope, table.key],
      name: "idempotency_keys_pkey",
    }),
    check(
      "idempotency_keys_key_check",
      sql`(char_length(key) >= 1) AND (char_length(key) <= 255)`,
    ),
  ],
);
