import { v5 as uuidv5 } from "uuid";

/** Namespace fixo dos ids do delivery. Não mude: os ids gerados deixariam de bater. */
const NAMESPACE = "3d0f6b52-8c1e-4f7a-9b2d-6e5c4a3b2f10";

export type DeliveryFact = "shipped" | "delivered";

/**
 * `message_id` determinístico do fato: o mesmo pedido gera sempre o mesmo id (UUID v5).
 *
 * É a idempotência do delivery sem banco: um `order.paid` reentregue publica de novo o mesmo
 * `delivery.shipped` (e agenda o mesmo `delivery.delivered`), e a inbox da api descarta a
 * cópia pelo `message_id`.
 */
export function factId(orderId: string, fact: DeliveryFact): string {
  return uuidv5(`${orderId}:${fact}`, NAMESPACE);
}
