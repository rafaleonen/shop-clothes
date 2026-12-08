import { AggregateRoot } from "@/core/aggregate-root";
import { left, right, type Either } from "@/core/either";
import type { Money } from "@/domain/value-objects/money.vo";
import type { OrderLines } from "@/domain/value-objects/order-lines.vo";
import type { OrderItem } from "./order-item.entity";
import { InvalidOrderTransitionError } from "@/domain/errors/order.errors";
import { InvalidValueError } from "@/domain/errors/shared.errors";
import {
  OrderCreated,
  OrderDelivered,
  OrderPaid,
  OrderPaymentFailed,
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
  paymentReference: string | null;
  failureReason: string | null;
  placedAt: Date;
  paidAt: Date | null;
  failedAt: Date | null;
  shippedAt: Date | null;
  deliveredAt: Date | null;
  version: number; // lock otimista: lido e incrementado pelo repositório
}

export interface PlaceOrderProps {
  userId: string;
  lines: OrderLines; // já garante: não vazio e sem produto repetido
  now: Date;
}

export class Order extends AggregateRoot<OrderProps> {
  private constructor(id: string, props: OrderProps) {
    super(id, props);
  }

  // Não falha: as regras dos itens já foram garantidas pelo OrderLines.
  static place(id: string, props: PlaceOrderProps): Order {
    const order = new Order(id, {
      userId: props.userId,
      lines: props.lines,
      status: OrderStatusEnum.Pending,
      paymentReference: null,
      failureReason: null,
      placedAt: props.now,
      paidAt: null,
      failedAt: null,
      shippedAt: null,
      deliveredAt: null,
      version: 0,
    });

    order.addEvent(
      new OrderCreated(order.id, {
        userId: order.userId,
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

  get version(): number {
    return this.props.version;
  }

  // ---- Comportamento: métodos com nome de negócio ----
  markPaid(
    paymentReference: string,
    now: Date,
  ): Either<InvalidValueError | InvalidOrderTransitionError, void> {
    const reference = paymentReference.trim();
    if (reference === "") {
      return left(
        new InvalidValueError("Order.paymentReference", "não pode ser vazio"),
      );
    }

    const transition = this.transitionTo(OrderStatusEnum.Paid);
    if (transition.isLeft()) return transition;

    this.props.paymentReference = reference;
    this.props.paidAt = now;
    this.addEvent(
      new OrderPaid(this.id, { paymentReference: reference, paidAt: now }),
    );
    return right(undefined);
  }

  markPaymentFailed(
    reason: string,
    now: Date,
  ): Either<InvalidValueError | InvalidOrderTransitionError, void> {
    const trimmed = reason.trim();
    if (trimmed === "") {
      return left(
        new InvalidValueError("Order.failureReason", "não pode ser vazio"),
      );
    }

    const transition = this.transitionTo(OrderStatusEnum.PaymentFailed);
    if (transition.isLeft()) return transition;

    this.props.failureReason = trimmed;
    this.props.failedAt = now;
    this.addEvent(
      new OrderPaymentFailed(this.id, { reason: trimmed, failedAt: now }),
    );
    return right(undefined);
  }

  ship(now: Date): Either<InvalidOrderTransitionError, void> {
    const transition = this.transitionTo(OrderStatusEnum.Shipped);
    if (transition.isLeft()) return transition;

    this.props.shippedAt = now;
    this.addEvent(new OrderShipped(this.id, { shippedAt: now }));
    return right(undefined);
  }

  deliver(now: Date): Either<InvalidOrderTransitionError, void> {
    const transition = this.transitionTo(OrderStatusEnum.Delivered);
    if (transition.isLeft()) return transition;

    this.props.deliveredAt = now;
    this.addEvent(new OrderDelivered(this.id, { deliveredAt: now }));
    return right(undefined);
  }

  private transitionTo(
    next: OrderStatus,
  ): Either<InvalidOrderTransitionError, void> {
    if (!canTransition(this.props.status, next)) {
      return left(new InvalidOrderTransitionError(this.props.status, next));
    }

    this.props.status = next;
    return right(undefined);
  }
}
