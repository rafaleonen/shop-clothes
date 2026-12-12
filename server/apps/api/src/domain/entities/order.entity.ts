import { AggregateRoot } from "@/core/aggregate-root";
import { left, right, type Either } from "@/core/either";
import type { CardLast4 } from "@/domain/value-objects/card-last4.vo";
import type { Money } from "@/domain/value-objects/money.vo";
import type { OrderLines } from "@/domain/value-objects/order-lines.vo";
import type { OrderItem } from "./order-item.entity";
import { InvalidOrderTransitionError } from "@/domain/errors/order.errors";
import { InvalidValueError } from "@/domain/errors/shared.errors";
import {
  OrderCreated,
  OrderDelivered,
  OrderDeliveryFailed,
  OrderPaid,
  OrderPaymentFailed,
  OrderRefunded,
  OrderShipped,
} from "@/domain/events/order.events";
import {
  type OrderStatus,
  OrderStatusEnum,
  canTransition,
} from "@/domain/enums/order.enums";

export interface OrderProps {
  userId: string;
  status: OrderStatus;
  lines: OrderLines;
  cardLast4: CardLast4; // cartão escolhido no checkout: os workers pagam com ele
  paymentReference: string | null;
  refundReference: string | null;
  // Motivo da falha de pagamento ou de entrega: os dois caminhos são exclusivos.
  failureReason: string | null;
  placedAt: Date;
  paidAt: Date | null;
  failedAt: Date | null; // falha de pagamento
  shippedAt: Date | null;
  deliveredAt: Date | null;
  deliveryFailedAt: Date | null;
  refundedAt: Date | null;
  version: number; // lock otimista: lido e incrementado pelo repositório
}

/**
 * Uma linha do histórico de status (tabela `order_status_history`). Registro do agregado, não
 * entidade: nasce numa transição e nunca muda (só cresce, como os movimentos do estoque).
 */
export interface OrderStatusChange {
  readonly status: OrderStatus;
  /** Motivo, nas falhas (pagamento recusado, entrega que não aconteceu); `null` nas demais. */
  readonly reason: string | null;
  /** Hora do fato: o mesmo `now` que a transição recebeu. */
  readonly occurredAt: Date;
}

export interface PlaceOrderProps {
  userId: string;
  cardLast4: CardLast4;
  lines: OrderLines; // já garante: não vazio e sem produto repetido
  now: Date;
}

export class Order extends AggregateRoot<OrderProps> {
  /**
   * Mudanças de status ainda não gravadas. O agregado não carrega o histórico do banco (só
   * acumula as novas): quem grava é o repositório, no create/update; quem lê é o
   * OrderStatusHistoryReader.
   */
  private statusChanges: OrderStatusChange[] = [];

  private constructor(id: string, props: OrderProps) {
    super(id, props);
  }

  // Não falha: as regras dos itens já foram garantidas pelo OrderLines.
  static place(id: string, props: PlaceOrderProps): Order {
    const order = new Order(id, {
      userId: props.userId,
      cardLast4: props.cardLast4,
      lines: props.lines,
      status: OrderStatusEnum.Pending,
      paymentReference: null,
      refundReference: null,
      failureReason: null,
      placedAt: props.now,
      paidAt: null,
      failedAt: null,
      shippedAt: null,
      deliveredAt: null,
      deliveryFailedAt: null,
      refundedAt: null,
      version: 0,
    });

    order.recordStatusChange(OrderStatusEnum.Pending, props.now);
    order.addEvent(
      new OrderCreated(order.id, props.now, {
        userId: order.userId,
        cardLast4: order.cardLast4.value,
        totalCents: order.total.cents,
        items: order.items.map((i) => ({
          productId: i.productId,
          quantity: i.quantity.value,
          unitPriceCents: i.unitPrice.cents,
        })),
      }),
    );

    return order;
  }

  /** Reconstrói a partir do banco, sem validar nem registrar eventos. */
  static restore(id: string, props: OrderProps): Order {
    return new Order(id, props);
  }

  // ---- Leitura ----
  get userId(): string {
    return this.props.userId;
  }

  get cardLast4(): CardLast4 {
    return this.props.cardLast4;
  }

  get status(): OrderStatus {
    return this.props.status;
  }

  get lines(): OrderLines {
    return this.props.lines;
  }

  get items(): readonly OrderItem[] {
    return this.props.lines.items;
  }

  /** Calculado a partir dos itens: nunca diverge deles. */
  get total(): Money {
    return this.props.lines.total;
  }

  get paymentReference(): string | null {
    return this.props.paymentReference;
  }

  get refundReference(): string | null {
    return this.props.refundReference;
  }

  get failureReason(): string | null {
    return this.props.failureReason;
  }

  get placedAt(): Date {
    return this.props.placedAt;
  }

  get paidAt(): Date | null {
    return this.props.paidAt;
  }

  get failedAt(): Date | null {
    return this.props.failedAt;
  }

  get shippedAt(): Date | null {
    return this.props.shippedAt;
  }

  get deliveredAt(): Date | null {
    return this.props.deliveredAt;
  }

  get deliveryFailedAt(): Date | null {
    return this.props.deliveryFailedAt;
  }

  get refundedAt(): Date | null {
    return this.props.refundedAt;
  }

  get version(): number {
    return this.props.version;
  }

  // ---- Comportamento: métodos com nome de negócio ----
  markPaid(
    paymentReference: string,
    now: Date,
  ): Either<InvalidValueError | InvalidOrderTransitionError, void> {
    const reference = Order.requireText(
      paymentReference,
      "Order.paymentReference",
    );
    if (reference.isLeft()) return left(reference.value);

    const transition = this.transitionTo(OrderStatusEnum.Paid, now);
    if (transition.isLeft()) return transition;

    this.props.paymentReference = reference.value;
    this.props.paidAt = now;
    this.addEvent(
      new OrderPaid(this.id, now, {
        userId: this.props.userId,
        paymentReference: reference.value,
        paidAt: now.toISOString(),
        items: this.items.map((i) => ({
          productId: i.productId,
          quantity: i.quantity.value,
        })),
      }),
    );
    return right(undefined);
  }

  markPaymentFailed(
    reason: string,
    now: Date,
  ): Either<InvalidValueError | InvalidOrderTransitionError, void> {
    const trimmed = Order.requireText(reason, "Order.failureReason");
    if (trimmed.isLeft()) return left(trimmed.value);

    const transition = this.transitionTo(OrderStatusEnum.PaymentFailed, now, trimmed.value);
    if (transition.isLeft()) return transition;

    this.props.failureReason = trimmed.value;
    this.props.failedAt = now;
    this.addEvent(
      new OrderPaymentFailed(this.id, now, {
        reason: trimmed.value,
        failedAt: now.toISOString(),
      }),
    );
    return right(undefined);
  }

  ship(now: Date): Either<InvalidOrderTransitionError, void> {
    const transition = this.transitionTo(OrderStatusEnum.Shipped, now);
    if (transition.isLeft()) return transition;

    this.props.shippedAt = now;
    this.addEvent(
      new OrderShipped(this.id, now, {
        userId: this.props.userId,
        shippedAt: now.toISOString(),
      }),
    );
    return right(undefined);
  }

  deliver(now: Date): Either<InvalidOrderTransitionError, void> {
    const transition = this.transitionTo(OrderStatusEnum.Delivered, now);
    if (transition.isLeft()) return transition;

    this.props.deliveredAt = now;
    this.addEvent(
      new OrderDelivered(this.id, now, { deliveredAt: now.toISOString() }),
    );
    return right(undefined);
  }

  /** A entrega falhou depois do envio: o pedido aguarda o estorno (compensação da saga). */
  markDeliveryFailed(
    reason: string,
    now: Date,
  ): Either<InvalidValueError | InvalidOrderTransitionError, void> {
    const trimmed = Order.requireText(reason, "Order.failureReason");
    if (trimmed.isLeft()) return left(trimmed.value);

    const transition = this.transitionTo(OrderStatusEnum.DeliveryFailed, now, trimmed.value);
    if (transition.isLeft()) return transition;

    this.props.failureReason = trimmed.value;
    this.props.deliveryFailedAt = now;
    this.addEvent(
      new OrderDeliveryFailed(this.id, now, {
        reason: trimmed.value,
        deliveryFailedAt: now.toISOString(),
      }),
    );
    return right(undefined);
  }

  /** O pagamento foi estornado depois da falha na entrega. Estado terminal. */
  markRefunded(
    refundReference: string,
    now: Date,
  ): Either<InvalidValueError | InvalidOrderTransitionError, void> {
    const reference = Order.requireText(
      refundReference,
      "Order.refundReference",
    );
    if (reference.isLeft()) return left(reference.value);

    const transition = this.transitionTo(OrderStatusEnum.Refunded, now);
    if (transition.isLeft()) return transition;

    this.props.refundReference = reference.value;
    this.props.refundedAt = now;
    this.addEvent(
      new OrderRefunded(this.id, now, {
        refundReference: reference.value,
        refundedAt: now.toISOString(),
      }),
    );
    return right(undefined);
  }

  /** Devolve e limpa as mudanças de status pendentes (o repositório grava no create/update). */
  pullStatusChanges(): OrderStatusChange[] {
    const pending = this.statusChanges;
    this.statusChanges = [];
    return pending;
  }

  /** Texto obrigatório vindo de outro sistema (gateway, delivery): sem espaços nas pontas e não vazio. */
  private static requireText(
    raw: string,
    field: string,
  ): Either<InvalidValueError, string> {
    const trimmed = raw.trim();
    if (trimmed === "") {
      return left(new InvalidValueError(field, "não pode ser vazio"));
    }
    return right(trimmed);
  }

  /** Muda o status e registra no histórico. Chamado depois de validar o resto da transição. */
  private transitionTo(
    next: OrderStatus,
    now: Date,
    reason: string | null = null,
  ): Either<InvalidOrderTransitionError, void> {
    if (!canTransition(this.props.status, next)) {
      return left(new InvalidOrderTransitionError(this.props.status, next));
    }

    this.props.status = next;
    this.recordStatusChange(next, now, reason);
    return right(undefined);
  }

  private recordStatusChange(status: OrderStatus, occurredAt: Date, reason: string | null = null): void {
    this.statusChanges.push({ status, reason, occurredAt });
  }
}
