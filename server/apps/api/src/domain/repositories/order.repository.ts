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
  /**
   * O número do pedido (`123` ou `#123`, exato) ou uma busca textual no nome do cliente (cada
   * palavra é o começo de uma palavra do nome). Ausente ou sem letras/dígitos = não filtra.
   */
  search?: string;
}

/**
 * O cliente do pedido como a listagem o traz (LEFT JOIN): só leitura, não é o agregado `User`.
 * `null` se o usuário não for encontrado (a FK impede; o LEFT JOIN não promete).
 */
export interface OrderCustomerSummary {
  readonly id: string;
  readonly name: string;
  readonly email: string;
}

/** Uma linha da listagem: o pedido, o número dele e o cliente. */
export interface OrderListItem {
  readonly order: Order;
  /**
   * Número sequencial para pessoas, atribuído pelo banco no INSERT (`orders.number`). Não é do
   * agregado (a identidade do pedido é o uuid): só existe depois de gravado, e só as leituras
   * o trazem.
   */
  readonly number: number;
  readonly user: OrderCustomerSummary | null;
}

export interface OrderRepository {
  /** O pedido com todos os itens. */
  findById(id: string): Promise<Order | null>;
  /**
   * Uma página de pedidos com os itens, o número e o cliente, do mais recente para o mais
   * antigo (`placed_at DESC, id DESC`; o id desempata pedidos do mesmo instante).
   */
  find(
    filter: OrderFilter,
    page: CursorPageRequest<OrderCursor>,
  ): Promise<CursorPage<OrderListItem, OrderCursor>>;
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
