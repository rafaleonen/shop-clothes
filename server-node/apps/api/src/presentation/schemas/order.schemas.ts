import { z } from "zod";
import { OrderStatusEnum } from "@/domain/enums/order.enums";
import { cursorQuerySchema } from "./pagination.schemas";

const nullableDate = z.iso.datetime().nullable();

export const orderItemSchema = z.object({
  id: z.uuid(),
  productId: z.uuid(),
  /** Snapshot do momento da compra: mudar o produto depois não altera o pedido. */
  sku: z.string(),
  productName: z.string(),
  unitPriceCents: z.number().int(),
  quantity: z.number().int(),
  subtotalCents: z.number().int(),
});

export const orderSchema = z.object({
  id: z.uuid(),
  userId: z.uuid(),
  status: z.enum(OrderStatusEnum),
  items: z.array(orderItemSchema),
  totalCents: z.number().int(),
  cardLast4: z.string(),
  paymentReference: z.string().nullable(),
  refundReference: z.string().nullable(),
  failureReason: z.string().nullable().describe("Motivo da falha de pagamento ou de entrega."),
  placedAt: z.iso.datetime(),
  paidAt: nullableDate,
  failedAt: nullableDate.describe("Falha de pagamento."),
  shippedAt: nullableDate,
  deliveredAt: nullableDate,
  deliveryFailedAt: nullableDate,
  refundedAt: nullableDate,
});

/** O cliente do pedido na listagem (LEFT JOIN em `users`). */
export const orderCustomerSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  email: z.string(),
});

/** Um item das listagens de pedidos: o pedido, o número e o cliente. */
export const orderListItemSchema = orderSchema.extend({
  number: z
    .number()
    .int()
    .describe("Número sequencial do pedido, para pessoas (a identidade continua sendo o `id`)."),
  user: orderCustomerSchema
    .nullable()
    .describe("null se o usuário não for encontrado (a FK impede; o LEFT JOIN não promete)."),
});

/** Uma linha da linha do tempo do pedido (`order_status_history`). */
export const orderStatusChangeSchema = z.object({
  status: z.enum(OrderStatusEnum),
  reason: z.string().nullable().describe("Motivo, nas falhas de pagamento e de entrega."),
  occurredAt: z.iso.datetime().describe("Hora do fato (ex.: quando o gateway aprovou), não a da gravação."),
});

export const orderStatusHistorySchema = z
  .array(orderStatusChangeSchema)
  .describe("Status por onde o pedido passou, em ordem cronológica (o primeiro é PENDING).");

export const orderIdParamsSchema = z.object({ id: z.uuid() });

/** Chave da listagem de pedidos (`placed_at DESC, id DESC`). */
const orderCursorSchema = z.object({
  placedAt: z.iso.datetime().transform((iso) => new Date(iso)),
  id: z.uuid(),
});

export const listMyOrdersQuerySchema = cursorQuerySchema(orderCursorSchema).extend({
  status: z.enum(OrderStatusEnum).optional(),
  search: z
    .string()
    .trim()
    .max(100)
    .optional()
    .describe(
      "Número do pedido (`123` ou `#123`, exato) ou busca textual no nome do cliente: cada palavra é o começo de uma palavra do nome.",
    ),
});

export const listOrdersQuerySchema = listMyOrdersQuerySchema.extend({
  userId: z.uuid().optional().describe("Só os pedidos deste cliente."),
});

/**
 * O formato dos 4 dígitos é regra do VO `CardLast4` (422 com `field`), igual nas três stacks;
 * aqui só a forma.
 */
export const placeOrderBodySchema = z.object({
  cardLast4: z
    .string()
    .describe("Os 4 últimos dígitos do cartão. No simulador: 0001 aprova, 0002 recusa, 0003 instável, 0004 fora do ar."),
});

/**
 * `Idempotency-Key`: opcional, mas o web deve mandar uma por tentativa de checkout (um UUID gerado
 * quando o usuário abre a tela de pagamento, reenviado nos retries). `looseObject`: os demais
 * headers (authorization, cookie...) passam intactos.
 */
export const placeOrderHeadersSchema = z.looseObject({
  "idempotency-key": z
    .string()
    .min(1)
    .max(255)
    .optional()
    .describe("Repetir o checkout com a mesma chave devolve o mesmo pedido, sem criar outro."),
});

export type OrderResponse = z.infer<typeof orderSchema>;
export type OrderListItemResponse = z.infer<typeof orderListItemSchema>;
export type OrderStatusChangeResponse = z.infer<typeof orderStatusChangeSchema>;
export type OrderIdParams = z.infer<typeof orderIdParamsSchema>;
export type ListMyOrdersQuery = z.infer<typeof listMyOrdersQuerySchema>;
export type ListOrdersQuery = z.infer<typeof listOrdersQuerySchema>;
export type PlaceOrderBody = z.infer<typeof placeOrderBodySchema>;
export type PlaceOrderHeaders = z.infer<typeof placeOrderHeadersSchema>;
