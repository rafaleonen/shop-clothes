import { z } from "zod";
import { InvalidMessageError } from "@/messaging/incoming-message";
import { OrderRoutingKeys, type OrderRoutingKey } from "@/messaging/topology";
import type { Recipient } from "./recipient-directory";

/** O texto de uma notificação, igual nos dois canais (assunto/título e corpo). */
export interface OrderMessage {
  readonly title: string;
  readonly body: string;
  /** Tags do ntfy (shortcodes de emoji). */
  readonly tags: readonly string[];
  /** Prioridade do ntfy: 1 (mínima) a 5 (urgente). */
  readonly priority: 1 | 2 | 3 | 4 | 5;
}

// Só os campos usados nos textos (payloads em api/src/domain/events/order.events.ts).
// Campos a mais são ignorados: o contrato pode crescer sem quebrar o notification.
const createdPayload = z.object({
  totalCents: z.number().int().nonnegative(),
  items: z.array(z.object({ quantity: z.number().int().positive() })),
});
const withReason = z.object({ reason: z.string().min(1) });
const anyPayload = z.object({});

const brl = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });

/** Centavos → "R$ 149,00". */
export const formatCents = (cents: number) => brl.format(cents / 100).replace(/\s/g, " ");

/** Os 8 primeiros caracteres do id: o bastante para o cliente reconhecer o pedido. */
export const shortOrderId = (orderId: string) => orderId.slice(0, 8);

/**
 * O texto de cada evento de pedido. Função pura: a mesma mensagem vai por e-mail e push.
 * Payload que não bate com o contrato → InvalidMessageError (DLQ, sem retry).
 */
export function buildOrderMessage(
  routingKey: OrderRoutingKey,
  body: unknown,
  recipient: Recipient,
  orderId: string,
): OrderMessage {
  const parse = <T>(schema: z.ZodType<T>): T => {
    const result = schema.safeParse(body);
    if (!result.success) {
      throw new InvalidMessageError(`payload de ${routingKey} inválido: ${z.prettifyError(result.error)}`);
    }
    return result.data;
  };

  const order = `#${shortOrderId(orderId)}`;
  const hello = `Olá, ${recipient.name}!`;

  switch (routingKey) {
    case OrderRoutingKeys.Created: {
      const { totalCents, items } = parse(createdPayload);
      const units = items.reduce((sum, item) => sum + item.quantity, 0);
      return {
        title: `Recebemos o seu pedido ${order}`,
        body: `${hello}\nO pedido ${order} (${units} ${units === 1 ? "item" : "itens"}, ${formatCents(totalCents)}) foi recebido e o pagamento está em processamento.`,
        tags: ["shopping_cart"],
        priority: 3,
      };
    }
    case OrderRoutingKeys.Paid:
      parse(anyPayload);
      return {
        title: `Pagamento aprovado: pedido ${order}`,
        body: `${hello}\nO pagamento do pedido ${order} foi aprovado. Agora é com a transportadora.`,
        tags: ["white_check_mark", "credit_card"],
        priority: 3,
      };
    case OrderRoutingKeys.PaymentFailed: {
      const { reason } = parse(withReason);
      return {
        title: `Pagamento recusado: pedido ${order}`,
        body: `${hello}\nNão conseguimos aprovar o pagamento do pedido ${order}.\nMotivo: ${reason}\nO pedido foi cancelado e nada foi cobrado.`,
        tags: ["x", "credit_card"],
        priority: 4,
      };
    }
    case OrderRoutingKeys.Shipped:
      parse(anyPayload);
      return {
        title: `Pedido ${order} a caminho`,
        body: `${hello}\nO pedido ${order} saiu para entrega.`,
        tags: ["truck"],
        priority: 3,
      };
    case OrderRoutingKeys.Delivered:
      parse(anyPayload);
      return {
        title: `Pedido ${order} entregue`,
        body: `${hello}\nO pedido ${order} foi entregue. Aproveite!`,
        tags: ["package", "tada"],
        priority: 3,
      };
    case OrderRoutingKeys.DeliveryFailed: {
      const { reason } = parse(withReason);
      return {
        title: `Falha na entrega do pedido ${order}`,
        body: `${hello}\nNão conseguimos entregar o pedido ${order}.\nMotivo: ${reason}\nO valor pago será estornado.`,
        tags: ["warning", "truck"],
        priority: 4,
      };
    }
    case OrderRoutingKeys.Refunded:
      parse(anyPayload);
      return {
        title: `Estorno do pedido ${order} concluído`,
        body: `${hello}\nO pagamento do pedido ${order} foi estornado.`,
        tags: ["money_with_wings"],
        priority: 3,
      };
  }
}
