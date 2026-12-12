import type { BestSellersRanking } from "@/application/ports/best-sellers-ranking";
import type { Logger } from "@/application/ports/logger";

export interface RecordBestSellersOnOrderPaidInput {
  /** eventId do order.paid (messageId no RabbitMQ). */
  eventId: string;
  orderId: string;
  paidAt: Date;
  items: readonly { productId: string; quantity: number }[];
}

/**
 * Handler do evento order.paid: soma as unidades vendidas ao ranking de mais vendidos.
 *
 * Não sabe que existe RabbitMQ: quem traduz a mensagem para este input é o consumer
 * em infrastructure/messaging. Duplicatas (at-least-once) são ignoradas pelo ranking.
 */
export class RecordBestSellersOnOrderPaid {
  constructor(
    private readonly ranking: BestSellersRanking,
    private readonly logger: Logger,
  ) {}

  async execute(input: RecordBestSellersOnOrderPaidInput): Promise<void> {
    const recorded = await this.ranking.record({
      eventId: input.eventId,
      soldAt: input.paidAt,
      items: input.items,
    });

    if (!recorded) {
      this.logger.debug("best_sellers.duplicate_ignored", {
        eventId: input.eventId,
        orderId: input.orderId,
      });
    }
  }
}
