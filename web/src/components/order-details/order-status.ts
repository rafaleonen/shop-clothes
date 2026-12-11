import type { OrderStatus as ApiOrderStatus } from "../../requests/orders";
import type { OrderStatus as TagStatus } from "../../shared/ui";

/** Status da API → variante da StatusTag. */
export const orderTagStatus: Record<ApiOrderStatus, TagStatus> = {
  PENDING: "pendente",
  PAID: "pago",
  PAYMENT_FAILED: "falhou",
  SHIPPED: "enviado",
  DELIVERED: "entregue",
  DELIVERY_FAILED: "entrega-falhou",
  REFUNDED: "estornado",
};

/**
 * Só para onde a API manda apenas o id do pedido (ex.: o extrato de estoque): as listagens
 * de pedidos trazem o `number` de verdade (o "#123"), que é o que deve aparecer na tela.
 *
 * Número curto derivado do id: os 8 últimos caracteres. O id é um
 * UUID v7, cujo começo é o horário (pedidos do mesmo minuto teriam o mesmo prefixo);
 * o final é aleatório.
 */
export function orderNumber(id: string) {
  return id.slice(-8).toUpperCase();
}
