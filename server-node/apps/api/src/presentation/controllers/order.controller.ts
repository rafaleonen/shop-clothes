import type { FastifyReply } from "fastify";
import type { LoadOrderById } from "@/application/use-cases/order/load-order-by-id.use-case";
import type { LoadOrders } from "@/application/use-cases/order/load-orders.use-case";
import type { PlaceOrder } from "@/application/use-cases/order/place-order.use-case";
import { handleDomainError } from "@/presentation/errors/error-handler";
import { presentPage } from "@/presentation/presenters/page.presenter";
import { OrderPresenter } from "@/presentation/presenters/order.presenter";
import type {
  ListMyOrdersQuery,
  ListOrdersQuery,
  OrderIdParams,
  PlaceOrderBody,
} from "@/presentation/schemas/order.schemas";

export interface OrderUseCases {
  place: PlaceOrder;
  list: LoadOrders;
  findById: LoadOrderById;
}

/**
 * Traduz HTTP ↔ caso de uso. Os métodos da loja recebem o `userId` do token (nunca do body
 * ou da query); os do painel, não. `left` vira resposta de erro pelo `kind` do DomainError.
 */
export class OrderController {
  constructor(private readonly useCases: OrderUseCases) {}

  /** Checkout do carrinho do usuário logado. */
  async place(userId: string, { cardLast4 }: PlaceOrderBody, reply: FastifyReply) {
    const result = await this.useCases.place.execute({ userId, cardLast4 });
    if (result.isLeft()) return handleDomainError(result.value, reply);

    return reply.status(201).send(OrderPresenter.toHttp(result.value));
  }

  async listMine(userId: string, { status, cursor, pageSize }: ListMyOrdersQuery) {
    const orders = await this.useCases.list.execute({
      userId,
      pageSize,
      ...(cursor !== undefined && { cursor }),
      ...(status !== undefined && { status }),
    });
    return presentPage(orders, pageSize, (order) => OrderPresenter.toHttp(order));
  }

  /** Pedido do usuário logado; o de outro usuário responde 404. */
  async findMine(userId: string, { id }: OrderIdParams, reply: FastifyReply) {
    const result = await this.useCases.findById.execute({ orderId: id, userId });
    if (result.isLeft()) return handleDomainError(result.value, reply);

    return OrderPresenter.toHttp(result.value);
  }

  async list({ userId, status, cursor, pageSize }: ListOrdersQuery) {
    const orders = await this.useCases.list.execute({
      pageSize,
      ...(cursor !== undefined && { cursor }),
      ...(userId !== undefined && { userId }),
      ...(status !== undefined && { status }),
    });
    return presentPage(orders, pageSize, (order) => OrderPresenter.toHttp(order));
  }

  async findById({ id }: OrderIdParams, reply: FastifyReply) {
    const result = await this.useCases.findById.execute({ orderId: id });
    if (result.isLeft()) return handleDomainError(result.value, reply);

    return OrderPresenter.toHttp(result.value);
  }
}
