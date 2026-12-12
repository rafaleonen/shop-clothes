import type { OrderStatusChange } from "@/domain/entities/order.entity";

/** Uma mudança já gravada: o `id` é o da tabela (bigint identity), que desempata a ordem. */
export interface RecordedOrderStatusChange extends OrderStatusChange {
  readonly id: number;
}

/**
 * Leitura do histórico de status de um pedido (tabela `order_status_history`). Não é
 * repositório do agregado: o `Order` só acumula as mudanças novas para gravar e nunca as
 * carrega de volta. É uma consulta para o cliente e o painel, como o StockMovementReader.
 */
export interface OrderStatusHistoryReader {
  /**
   * Em ordem cronológica (`occurred_at ASC, id ASC`). Sem paginação: um pedido passa por no
   * máximo quatro status. Pedido sem histórico (ou inexistente) → lista vazia.
   */
  findByOrder(orderId: string): Promise<RecordedOrderStatusChange[]>;
}
