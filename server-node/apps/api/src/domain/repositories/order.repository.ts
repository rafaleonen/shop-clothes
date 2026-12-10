import type { Either } from "@/core/either";
import type { CursorPage, CursorPageRequest } from "@/core/pagination";
import type { Order } from "@/domain/entities/order.entity";
import type { OrderStatus } from "@/domain/enums/order.enums";
import type { OrderVersionConflictError } from "@/domain/errors/order.errors";

/** Chave de ordenação da listagem: o cursor da próxima página. */
export interface OrderCursor {
  placedAt: Date;
  id: string;
}

/** Filtros da listagem; ausente = não filtra. */
export interface OrderFilter {
  userId?: string;
  status?: OrderStatus;
}

export interface OrderRepository {
  /** O pedido com todos os itens. */
  findById(id: string): Promise<Order | null>;
  /**
   * Uma página de pedidos com os itens, do mais recente para o mais antigo
   * (`placed_at DESC, id DESC`; o id desempata pedidos do mesmo instante).
   */
  find(
    filter: OrderFilter,
    page: CursorPageRequest<OrderCursor>,
  ): Promise<CursorPage<Order, OrderCursor>>;
  /**
   * Insere um pedido novo (version 0) com os itens, numa transação.
   * Não grava os eventos: eles continuam em `order.pullEvents()` para o caso de uso
   * gravar no outbox na mesma UnitOfWork.
   */
  create(order: Order): Promise<void>;
  /**
   * Atualiza um pedido existente (status, referências, datas). Os itens não mudam depois do
   * checkout, então não são regravados.
   * Lock otimista: grava só se a version no banco ainda for `order.version`, e incrementa.
   * Se outro processo alterou o pedido antes → OrderVersionConflictError. Depois de um update
   * bem-sucedido a instância fica com a version antiga: para alterar de novo, recarregue.
   */
  update(order: Order): Promise<Either<OrderVersionConflictError, void>>;
}
