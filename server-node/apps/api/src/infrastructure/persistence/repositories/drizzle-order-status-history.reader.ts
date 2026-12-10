import { asc, eq } from "drizzle-orm";
import type {
  OrderStatusHistoryReader,
  RecordedOrderStatusChange,
} from "@/application/ports/order-status-history-reader";
import type { DB } from "../client";
import { orderStatusHistory } from "../drizzle/schema";
import { OrderMapper } from "../mappers/order.mapper";

export class DrizzleOrderStatusHistoryReader implements OrderStatusHistoryReader {
  constructor(private readonly db: DB) {}

  async findByOrder(orderId: string): Promise<RecordedOrderStatusChange[]> {
    const rows = await this.db
      .select()
      .from(orderStatusHistory)
      .where(eq(orderStatusHistory.orderId, orderId))
      // O índice (order_id, occurred_at) atende o filtro e a ordem; o id desempata o mesmo instante.
      .orderBy(asc(orderStatusHistory.occurredAt), asc(orderStatusHistory.id));

    return rows.map((row) => OrderMapper.statusChangeToRecord(row));
  }
}
