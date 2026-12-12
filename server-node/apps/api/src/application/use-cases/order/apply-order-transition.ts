import { left, right, type Either } from "@/core/either";
import type { Clock } from "@/application/ports/clock";
import type { Logger } from "@/application/ports/logger";
import { noOrderMetrics, type OrderMetrics } from "@/application/ports/order-metrics";
import type { Repositories, UnitOfWork } from "@/application/ports/unit-of-work";
import type { Order } from "@/domain/entities/order.entity";
import type { OrderStatus } from "@/domain/enums/order.enums";
import {
  OrderNotFoundError,
  type InvalidOrderTransitionError,
  type OrderVersionConflictError,
} from "@/domain/errors/order.errors";
import type { InvalidValueError } from "@/domain/errors/shared.errors";

/** O pedido a alterar e quando o fato aconteceu. */
export interface OrderTransitionTarget {
  orderId: string;
  /**
   * Quando o fato aconteceu, segundo quem o produziu: a data no payload do delivery
   * (`deliveredAt`...), o `processedAt` da resposta do payment ou, num comando do painel
   * (`POST /orders/:id/ship`), o relógio da api. Vira a data da transição (`paidAt`,
   * `shippedAt`...) e o `occurredAt` do evento `order.*`. Numa mensagem, o relógio da api só
   * marca quando ela foi processada (inbox): o atraso da fila não entra no tempo de entrega.
   */
  occurredAt: Date;
}

/** A mensagem que disparou a transição: a inbox deduplica por (eventId, consumer). */
export interface OrderTransitionTrigger extends OrderTransitionTarget {
  /** messageId da mensagem processada (ex.: o eventId de `delivery.delivered`). */
  eventId: string;
  /** Quem está processando (o nome da fila). */
  consumer: string;
}

/**
 * - `applied`: o status mudou e o evento `order.*` foi para o outbox;
 * - `duplicate`: a mesma mensagem já tinha sido processada (inbox); nada mudou (só com
 *   `OrderTransitionTrigger`);
 * - `already_applied`: outra mensagem já levou o pedido a este status; nada mudou.
 */
export type OrderTransitionOutcome = "applied" | "duplicate" | "already_applied";

/** Erros comuns a toda transição. Os específicos (ex.: estoque no pagamento) entram em `E`. */
export type OrderTransitionError =
  | OrderNotFoundError
  | InvalidOrderTransitionError
  | InvalidValueError
  | OrderVersionConflictError;

export interface OrderTransitionDependencies {
  unitOfWork: UnitOfWork;
  clock: Clock;
  logger: Logger;
  /** Métricas de negócio (contagem e tempo desde o checkout). Sem ela, nada é medido. */
  metrics?: OrderMetrics;
}

/**
 * O caminho comum das transições de status, numa UnitOfWork:
 * 1. se veio de uma mensagem (`OrderTransitionTrigger`), registra na inbox (já registrada →
 *    `duplicate`). Um comando HTTP (`OrderTransitionTarget`) não tem mensagem: repetir cai em
 *    `already_applied` no passo 3;
 * 2. carrega o pedido (não existe → OrderNotFoundError);
 * 3. já está no status de destino → `already_applied` (a entrega é at-least-once e o mesmo fato
 *    pode chegar em mensagens diferentes); qualquer outro status inválido vira
 *    InvalidOrderTransitionError pela máquina de estados do agregado;
 * 4. `apply` chama o método do agregado com a hora do fato (`trigger.occurredAt`) (e o que mais a transição precisar na mesma transação);
 * 5. grava o pedido (lock otimista: OrderVersionConflictError se outro processo mudou antes) e
 *    os eventos de domínio no outbox: a api é a única que publica `order.*`.
 *
 * Qualquer `left` desfaz tudo, inclusive a inbox: o retry do consumer processa de novo (um
 * conflito de version resolve na próxima entrega; uma transição inválida acaba na DLQ).
 *
 * Depois do commit, só quando o resultado é `applied`, registra a métrica de negócio: uma
 * duplicata ou um `already_applied` não contam de novo.
 */
export async function applyOrderTransition<E>(
  { unitOfWork, clock, logger, metrics = noOrderMetrics }: OrderTransitionDependencies,
  trigger: OrderTransitionTrigger | OrderTransitionTarget,
  target: OrderStatus,
  apply: (order: Order, now: Date, repositories: Repositories) => Promise<Either<E, void>>,
): Promise<Either<OrderTransitionError | E, OrderTransitionOutcome>> {
  // Lido dentro da transação, usado na métrica depois do commit.
  let placedAt: Date | undefined;
  const result = await unitOfWork.run(
    async (repositories): Promise<Either<OrderTransitionError | E, OrderTransitionOutcome>> => {
      const { inbox, orders, outbox } = repositories;

      if ("eventId" in trigger) {
        const isNew = await inbox.register({
          messageId: trigger.eventId,
          consumer: trigger.consumer,
          processedAt: clock.now(),
        });
        if (!isNew) return right("duplicate");
      }

      const order = await orders.findById(trigger.orderId);
      if (!order) return left(new OrderNotFoundError(trigger.orderId));
      if (order.status === target) return right("already_applied");
      placedAt = order.placedAt;

      const applied = await apply(order, trigger.occurredAt, repositories);
      if (applied.isLeft()) return left(applied.value);

      const updated = await orders.update(order);
      if (updated.isLeft()) return left(updated.value);

      await outbox.add("order", order.pullEvents());
      return right("applied");
    },
  );

  const ctx = {
    orderId: trigger.orderId,
    ...("eventId" in trigger && { eventId: trigger.eventId }),
    status: target,
  };
  if (result.isLeft()) {
    logger.warn("order.transition_rejected", { ...ctx, error: result.value });
  } else if (result.value === "applied") {
    logger.info("order.status_changed", ctx);
    if (placedAt) metrics.statusChanged({ status: target, placedAt, occurredAt: trigger.occurredAt });
  } else {
    logger.debug(`order.transition_${result.value}`, ctx);
  }
  return result;
}
