import type { FastifyReply } from "fastify";
import type { LoadOrderById } from "@/application/use-cases/order/load-order-by-id.use-case";
import type { LoadOrderStatusHistory } from "@/application/use-cases/order/load-order-status-history.use-case";
import type { LoadOrders } from "@/application/use-cases/order/load-orders.use-case";
import type { ShipOrder } from "@/application/use-cases/order/ship-order.use-case";
import type { PlaceOrder } from "@/application/use-cases/order/place-order.use-case";
import { handleDomainError } from "@/presentation/errors/error-handler";
import { presentPage } from "@/presentation/presenters/page.presenter";
import { OrderPresenter } from "@/presentation/presenters/order.presenter";
import type {
  ListMyOrdersQuery,
  ListOrdersQuery,
  OrderIdParams,
  PlaceOrderBody,
  PlaceOrderHeaders,
} from "@/presentation/schemas/order.schemas";

export interface OrderUseCases {
  place: PlaceOrder;
  list: LoadOrders;
  findById: LoadOrderById;
  history: LoadOrderStatusHistory;
  ship: ShipOrder;
}

/**
 * Traduz HTTP ↔ caso de uso. Os métodos da loja recebem o `userId` do token (nunca do body
 * ou da query); os do painel, não. `left` vira resposta de erro pelo `kind` do DomainError.
 */
export class OrderController {
  constructor(private readonly useCases: OrderUseCases) {}

  /**
   * Checkout do carrinho do usuário logado. Uma repetição com a mesma Idempotency-Key devolve a
   * mesma resposta (201 com o pedido da primeira), mais o header `Idempotent-Replayed: true`.
   */
  async place(
    userId: string,
    { cardLast4 }: PlaceOrderBody,
    { "idempotency-key": idempotencyKey }: PlaceOrderHeaders,
    reply: FastifyReply,
  ) {
    const result = await this.useCases.place.execute({
      userId,
      cardLast4,
      ...(idempotencyKey !== undefined && { idempotencyKey }),
    });
    if (result.isLeft()) return handleDomainError(result.value, reply);

    const { order, replayed } = result.value;
    if (replayed) reply.header("idempotent-replayed", "true");
    return reply.status(201).send(OrderPresenter.toHttp(order));
  }

  async listMine(userId: string, { status, search, cursor, pageSize }: ListMyOrdersQuery) {
    const orders = await this.useCases.list.execute({
      userId,
      pageSize,
      ...(cursor !== undefined && { cursor }),
      ...(status !== undefined && { status }),
      ...(search !== undefined && { search }),
    });
    return presentPage(orders, pageSize, (item) => OrderPresenter.toListHttp(item));
  }

  /** Pedido do usuário logado; o de outro usuário responde 404. */
  async findMine(userId: string, { id }: OrderIdParams, reply: FastifyReply) {
    const result = await this.useCases.findById.execute({ orderId: id, userId });
    if (result.isLeft()) return handleDomainError(result.value, reply);

    return OrderPresenter.toHttp(result.value);
  }

  /** Linha do tempo de um pedido do usuário logado; o de outro usuário responde 404. */
  async findMyHistory(userId: string, { id }: OrderIdParams, reply: FastifyReply) {
    const result = await this.useCases.history.execute({ orderId: id, userId });
    if (result.isLeft()) return handleDomainError(result.value, reply);

    return result.value.map((change) => OrderPresenter.statusChangeToHttp(change));
  }

  async list({ userId, status, search, cursor, pageSize }: ListOrdersQuery) {
    const orders = await this.useCases.list.execute({
      pageSize,
      ...(cursor !== undefined && { cursor }),
      ...(userId !== undefined && { userId }),
      ...(status !== undefined && { status }),
      ...(search !== undefined && { search }),
    });
    return presentPage(orders, pageSize, (item) => OrderPresenter.toListHttp(item));
  }

  async findById({ id }: OrderIdParams, reply: FastifyReply) {
    const result = await this.useCases.findById.execute({ orderId: id });
    if (result.isLeft()) return handleDomainError(result.value, reply);

    return OrderPresenter.toHttp(result.value);
  }

  async findHistory({ id }: OrderIdParams, reply: FastifyReply) {
    const result = await this.useCases.history.execute({ orderId: id });
    if (result.isLeft()) return handleDomainError(result.value, reply);

    return result.value.map((change) => OrderPresenter.statusChangeToHttp(change));
  }

  /** Painel: despacha um pedido pago. Já despachado → 200 com o pedido como está. */
  async ship({ id }: OrderIdParams, reply: FastifyReply) {
    const result = await this.useCases.ship.execute({ orderId: id });
    if (result.isLeft()) return handleDomainError(result.value, reply);

    return OrderPresenter.toHttp(result.value);
  }
}
