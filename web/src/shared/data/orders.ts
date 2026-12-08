import type { OrderStatus } from "../ui";

export type OrderStep =
  | "received"
  | "awaiting_payment"
  | "payment_approved"
  | "payment_failed"
  | "shipped"
  | "delivered";

export type OrderItem = {
  /** Referência a `products[].id` em `catalog.ts`. */
  productId: string;
  color: string;
  size: string;
  quantity: number;
  /** Preço unitário pago na compra, em centavos. */
  unitPrice: number;
};

export type OrderEvent = {
  step: OrderStep;
  /** Data/hora ISO (horário local). */
  date: string;
};

export type Order = {
  id: string;
  number: number;
  status: OrderStatus;
  /** Data/hora ISO (horário local). */
  createdAt: string;
  /** Frete em centavos (0 = grátis). */
  shipping: number;
  /** Últimos 4 dígitos do cartão usado (cartões de teste do payment: 0001 a 0004). */
  cardLast4: string;
  items: OrderItem[];
  /** Eventos já ocorridos, em ordem cronológica. */
  events: OrderEvent[];
};

export const orders: Order[] = [
  {
    "id": "order-4815",
    "number": 4815,
    "status": "entregue",
    "createdAt": "2026-05-12T13:02:00",
    "shipping": 0,
    "cardLast4": "0001",
    "items": [
      { "productId": "tenis-volt-runner", "color": "Branco/Roxo", "size": "42", "quantity": 1, "unitPrice": 69900 },
      { "productId": "camiseta-oversized-pulse", "color": "Preto", "size": "G", "quantity": 2, "unitPrice": 14900 }
    ],
    "events": [
      { "step": "received", "date": "2026-05-12T13:02:00" },
      { "step": "awaiting_payment", "date": "2026-05-12T13:02:00" },
      { "step": "payment_approved", "date": "2026-05-12T13:10:00" },
      { "step": "shipped", "date": "2026-05-14T08:10:00" },
      { "step": "delivered", "date": "2026-05-17T16:32:00" }
    ]
  },
  {
    "id": "order-4829",
    "number": 4829,
    "status": "pendente",
    "createdAt": "2026-12-06T10:24:00",
    "shipping": 0,
    "cardLast4": "0003",
    "items": [
      { "productId": "calca-cargo-orbit", "color": "Preto", "size": "40", "quantity": 1, "unitPrice": 32900 }
    ],
    "events": [
      { "step": "received", "date": "2026-12-06T10:24:00" },
      { "step": "awaiting_payment", "date": "2026-12-06T10:24:00" }
    ]
  },
  {
    "id": "order-4826",
    "number": 4826,
    "status": "enviado",
    "createdAt": "2026-12-04T19:42:00",
    "shipping": 0,
    "cardLast4": "0001",
    "items": [
      { "productId": "camiseta-neon-grid", "color": "Preto", "size": "M", "quantity": 1, "unitPrice": 16900 }
    ],
    "events": [
      { "step": "received", "date": "2026-12-04T19:42:00" },
      { "step": "awaiting_payment", "date": "2026-12-04T19:42:00" },
      { "step": "payment_approved", "date": "2026-12-04T19:45:00" },
      { "step": "shipped", "date": "2026-12-05T09:15:00" }
    ]
  },
  {
    "id": "order-4802",
    "number": 4802,
    "status": "entregue",
    "createdAt": "2026-04-21T15:30:00",
    "shipping": 0,
    "cardLast4": "0001",
    "items": [
      { "productId": "tenis-night-court", "color": "Preto", "size": "41", "quantity": 1, "unitPrice": 79900 },
      { "productId": "calca-jogger-drift", "color": "Grafite", "size": "42", "quantity": 1, "unitPrice": 29900 }
    ],
    "events": [
      { "step": "received", "date": "2026-04-21T15:30:00" },
      { "step": "awaiting_payment", "date": "2026-04-21T15:30:00" },
      { "step": "payment_approved", "date": "2026-04-21T15:36:00" },
      { "step": "shipped", "date": "2026-04-23T10:05:00" },
      { "step": "delivered", "date": "2026-04-26T14:48:00" }
    ]
  }
];
