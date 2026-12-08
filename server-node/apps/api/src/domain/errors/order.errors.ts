import { DomainError } from "@/core/error";

export class EmptyOrderError extends DomainError {
  readonly code = "empty_order";
  readonly kind = "validation" as const;
  constructor() {
    super("Um pedido precisa ter pelo menos um item");
  }
}

export class DuplicateOrderItemError extends DomainError {
  readonly code = "duplicate_order_item";
  readonly kind = "validation" as const;
  constructor(productId: string) {
    super(`Produto repetido no pedido: ${productId}`);
  }
}

export class InvalidOrderTransitionError extends DomainError {
  readonly code = "invalid_order_transition";
  readonly kind = "conflict" as const;
  constructor(from: string, to: string) {
    super(`Transição de pedido inválida: ${from} -> ${to}`);
  }
}

export class OrderNotFoundError extends DomainError {
  readonly code = "order_not_found";
  readonly kind = "not_found" as const;
  constructor(orderId: string) {
    super(`Pedido não encontrado: ${orderId}`);
  }
}
