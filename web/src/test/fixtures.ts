import type { Cart } from "../requests/cart";
import type { Category } from "../requests/categories";
import type { Order, OrderListItem } from "../requests/orders";
import type { CatalogProduct, Product, ProductListItem } from "../requests/products";
import type { SessionUser } from "../requests/sessions";
import type { StockLevel } from "../requests/stock";
import type { User } from "../requests/users";

/**
 * Respostas da API com valores válidos, no formato do contrato (tipos gerados).
 * Sobrescreva só o que o teste precisa: `makeProduct({ inStock: false })`.
 */

const NOW = "2026-01-01T10:00:00.000Z";

export const ids = {
  user: "00000000-0000-4000-8000-000000000001",
  product: "00000000-0000-4000-8000-000000000101",
  product2: "00000000-0000-4000-8000-000000000102",
  category: "00000000-0000-4000-8000-000000000201",
  category2: "00000000-0000-4000-8000-000000000202",
  order: "00000000-0000-4000-8000-000000000301",
};

export function makeUser(override: Partial<User> = {}): User {
  return {
    id: ids.user,
    name: "Maria",
    email: "maria@shop.local",
    role: "CUSTOMER",
    phone: null,
    createdAt: NOW,
    updatedAt: NOW,
    ...override,
  };
}

export function makeSession(user: Partial<SessionUser> = {}, accessToken = "token-1") {
  return { accessToken, user: makeUser(user) };
}

export function makeCategory(override: Partial<Category> = {}): Category {
  return { id: ids.category, name: "Tênis", slug: "tenis", parentId: null, ...override };
}

export function makeProduct(override: Partial<Product> = {}): Product {
  return {
    id: ids.product,
    categoryId: ids.category,
    sku: "TENIS-VOLT-RUNNER",
    name: "Tênis Volt Runner",
    description: "Cabedal em mesh respirável.",
    priceCents: 69900,
    imageUrl: null,
    active: true,
    createdAt: NOW,
    updatedAt: NOW,
    ...override,
  };
}

export function makeCatalogProduct(override: Partial<CatalogProduct> = {}): CatalogProduct {
  return { ...makeProduct(), inStock: true, ...override };
}

/** Item de `GET /products`: o produto do catálogo mais a `category` (a de `makeCategory`). */
export function makeProductListItem(override: Partial<ProductListItem> = {}): ProductListItem {
  const { id, name, slug } = makeCategory();
  return { ...makeCatalogProduct(), category: { id, name, slug }, ...override };
}

/** Página de uma listagem por cursor (`nextCursor: null` = última). */
export function makePage<T>(items: T[], nextCursor: string | null = null) {
  return { items, pageSize: 10, nextCursor };
}

export function makeCart(override: Partial<Cart> = {}): Cart {
  return { items: [{ productId: ids.product, quantity: 1 }], totalQuantity: 1, ...override };
}

export function makeOrder(override: Partial<Order> = {}): Order {
  return {
    id: ids.order,
    userId: ids.user,
    status: "PENDING",
    items: [
      {
        id: "00000000-0000-4000-8000-000000000401",
        productId: ids.product,
        sku: "TENIS-VOLT-RUNNER",
        productName: "Tênis Volt Runner",
        unitPriceCents: 69900,
        quantity: 1,
        subtotalCents: 69900,
      },
    ],
    totalCents: 69900,
    cardLast4: "0001",
    paymentReference: null,
    refundReference: null,
    failureReason: null,
    placedAt: NOW,
    paidAt: null,
    failedAt: null,
    shippedAt: null,
    deliveredAt: null,
    deliveryFailedAt: null,
    refundedAt: null,
    ...override,
  };
}

/**
 * Item das listagens de pedidos: o pedido mais o `number` (padrão 301, o final de
 * `ids.order`) e o `user` (o de `makeUser`).
 */
export function makeOrderListItem(override: Partial<OrderListItem> = {}): OrderListItem {
  const { id, name, email } = makeUser();
  return { ...makeOrder(), number: 301, user: { id, name, email }, ...override };
}

export function makeStockLevel(override: Partial<StockLevel> = {}): StockLevel {
  return { productId: ids.product, onHand: 10, reserved: 2, available: 8, ...override };
}
