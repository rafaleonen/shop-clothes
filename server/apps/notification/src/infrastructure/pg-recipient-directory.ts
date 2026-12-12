import type { Pool } from "pg";
import type { Recipient, RecipientDirectory } from "@/notifications/recipient-directory";

interface RecipientRow {
  user_id: string;
  name: string;
  email: string;
  phone: string | null;
}

/**
 * Dono do pedido direto no Postgres, só leitura. O schema é da api (contracts/db/migrations):
 * o notification depende só de `orders.user_id` e de `users.{name,email,phone}`.
 */
export class PgRecipientDirectory implements RecipientDirectory {
  constructor(private readonly pool: Pick<Pool, "query">) {}

  async findByOrderId(orderId: string): Promise<Recipient | null> {
    const { rows } = await this.pool.query<RecipientRow>(
      `SELECT u.id AS user_id, u.name, u.email, u.phone
         FROM orders o
         JOIN users u ON u.id = o.user_id
        WHERE o.id = $1`,
      [orderId],
    );
    const row = rows[0];
    if (row === undefined) return null;
    return { userId: row.user_id, name: row.name, email: row.email, phone: row.phone };
  }
}
