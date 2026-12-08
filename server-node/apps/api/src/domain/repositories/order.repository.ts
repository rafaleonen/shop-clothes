import type { Order } from "@/domain/entities/order.entity";

export interface OrderRepository {
  findById(id: string): Promise<Order | null>;
  /** Insere um pedido novo (version 0), com os itens. */
  create(order: Order): Promise<void>;
  /** Atualiza um pedido existente. Falha se a version no banco mudou (lock otimista). */
  update(order: Order): Promise<void>;
}
