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
