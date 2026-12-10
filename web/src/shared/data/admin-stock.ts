import { products, type Product } from "./catalog";

type StockLevel = {
  sku: string;
  /** Livre para venda. */
  available: number;
  /** Reservado por pedidos pendentes. */
  reserved: number;
  /** Em trânsito (compras ainda não recebidas). */
  incoming: number;
  /** Abaixo disso, o SKU aparece como "abaixo do mínimo". */
  minimum: number;
};

const stockLevels: Record<string, StockLevel> = {
  "camiseta-oversized-pulse": { sku: "SL-CAM-PUL-PT", available: 34, reserved: 8, incoming: 20, minimum: 15 },
  "calca-cargo-orbit": { sku: "SL-CAL-ORB-PT", available: 22, reserved: 7, incoming: 0, minimum: 10 },
  "tenis-volt-runner": { sku: "SL-TEN-VOL-BR", available: 11, reserved: 7, incoming: 24, minimum: 12 },
  "camiseta-neon-grid": { sku: "SL-CAM-NEO-GF", available: 24, reserved: 4, incoming: 0, minimum: 10 },
  "calca-jogger-drift": { sku: "SL-CAL-DRF-CZ", available: 37, reserved: 4, incoming: 0, minimum: 10 },
  "tenis-night-court": { sku: "SL-TEN-NGT-PT", available: 9, reserved: 3, incoming: 30, minimum: 12 },
  "camiseta-essential": { sku: "SL-CAM-ESS-BR", available: 52, reserved: 8, incoming: 0, minimum: 20 },
  "tenis-halo-low": { sku: "SL-TEN-HAL-BR", available: 0, reserved: 0, incoming: 36, minimum: 8 },
};

export type StockItem = StockLevel & {
  product: Product;
  /** Físico = disponível + reservado. */
  onHand: number;
  low: boolean;
};

/** Estoque por SKU (dados ilustrativos). */
export const stockItems: StockItem[] = products.map((product) => {
  const level = stockLevels[product.id] ?? {
    sku: product.id.toUpperCase(),
    available: 0,
    reserved: 0,
    incoming: 0,
    minimum: 0,
  };
  return {
    ...level,
    product,
    onHand: level.available + level.reserved,
    low: level.available < level.minimum,
  };
});

export type StockMovementType = "entrada" | "saida" | "definir";

export type StockMovement = {
  type: StockMovementType;
  title: string;
  occurredAt: string;
  /** Unidades movimentadas; em `definir`, a quantidade final. */
  quantity: number;
};

/** Últimas movimentações por produto, mais recente primeiro (dados ilustrativos). */
export const stockMovements: Record<string, StockMovement[]> = {
  "camiseta-oversized-pulse": [
    { type: "saida", title: "Venda · Pedido #4829", occurredAt: "2026-12-06T09:12:00", quantity: 2 },
    { type: "entrada", title: "Entrada de fornecedor", occurredAt: "2026-11-30T14:20:00", quantity: 30 },
  ],
  "calca-cargo-orbit": [
    { type: "saida", title: "Venda · Pedido #4826", occurredAt: "2026-12-04T19:42:00", quantity: 1 },
    { type: "definir", title: "Inventário", occurredAt: "2026-11-15T18:03:00", quantity: 30 },
  ],
  "tenis-volt-runner": [
    { type: "saida", title: "Venda · Pedido #4830", occurredAt: "2026-12-06T10:42:00", quantity: 1 },
    { type: "entrada", title: "Entrada de fornecedor", occurredAt: "2026-11-28T09:15:00", quantity: 20 },
    { type: "definir", title: "Inventário", occurredAt: "2026-11-15T18:03:00", quantity: 14 },
  ],
  "camiseta-neon-grid": [
    { type: "entrada", title: "Devolução de cliente", occurredAt: "2026-12-02T11:05:00", quantity: 1 },
  ],
  "calca-jogger-drift": [
    { type: "saida", title: "Avaria", occurredAt: "2026-11-29T16:40:00", quantity: 3 },
    { type: "entrada", title: "Entrada de fornecedor", occurredAt: "2026-11-20T08:30:00", quantity: 25 },
  ],
  "tenis-night-court": [
    { type: "saida", title: "Venda · Pedido #4827", occurredAt: "2026-12-05T13:18:00", quantity: 1 },
    { type: "saida", title: "Venda · Pedido #4821", occurredAt: "2026-12-01T20:02:00", quantity: 2 },
  ],
  "camiseta-essential": [
    { type: "entrada", title: "Entrada de fornecedor", occurredAt: "2026-11-25T10:00:00", quantity: 40 },
  ],
  "tenis-halo-low": [
    { type: "saida", title: "Venda · Pedido #4818", occurredAt: "2026-11-27T17:55:00", quantity: 1 },
    { type: "definir", title: "Inventário", occurredAt: "2026-11-15T18:03:00", quantity: 1 },
  ],
};

/** Motivos de ajuste por tipo de movimentação. */
export const movementReasons: Record<StockMovementType, string[]> = {
  entrada: ["Recebimento de fornecedor", "Devolução de cliente", "Transferência entre lojas"],
  saida: ["Avaria", "Perda ou extravio", "Uso interno"],
  definir: ["Inventário", "Correção de lançamento"],
};
