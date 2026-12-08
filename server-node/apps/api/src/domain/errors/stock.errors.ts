import { DomainError } from "@/core/error";

export class InsufficientStockError extends DomainError {
  readonly code = "insufficient_stock";
  readonly kind = "conflict" as const; // 409
  constructor(
    readonly productId: string,
    readonly requested: number,
    readonly available: number,
  ) {
    super(
      `Estoque insuficiente para ${productId}: pedido ${requested}, disponível ${available}`,
    );
  }
}

export class InvalidStockOperationError extends DomainError {
  readonly code = "invalid_stock_operation";
  readonly kind = "invariant" as const;
  constructor(readonly message: string) {
    super(message);
  }
}
