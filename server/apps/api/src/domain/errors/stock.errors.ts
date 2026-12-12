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

/**
 * Lock otimista: o saldo mudou no banco desde que foi lido (outro checkout ou worker chegou antes).
 * Quem recebe deve recarregar o estoque e tentar de novo.
 */
export class StockVersionConflictError extends DomainError {
  readonly code = "stock_version_conflict";
  readonly kind = "conflict" as const;
  constructor(
    readonly productId: string,
    readonly expectedVersion: number,
  ) {
    super(
      `Estoque de ${productId} foi alterado por outro processo (versão esperada: ${expectedVersion})`,
    );
  }
}

/**
 * O movimento (pedido, produto, tipo) já foi gravado: a reserva, liberação ou confirmação desse
 * pedido já aconteceu (ex.: mensagem reentregue na compensação da saga). Nada foi alterado;
 * para o consumer, é sinal de que pode dar `ack`.
 */
export class StockMovementAlreadyRecordedError extends DomainError {
  readonly code = "stock_movement_already_recorded";
  readonly kind = "conflict" as const;
  constructor(readonly productId: string) {
    super(`Movimento de estoque já registrado para ${productId} neste pedido`);
  }
}

export class InvalidStockOperationError extends DomainError {
  readonly code = "invalid_stock_operation";
  readonly kind = "invariant" as const;
  constructor(readonly message: string) {
    super(message);
  }
}

/** O produto não tem registro de saldo (ex.: cadastrado antes do estoque existir). */
export class StockItemNotFoundError extends DomainError {
  readonly code = "stock_not_found";
  readonly kind = "not_found" as const;
  constructor(readonly productId: string) {
    super(`Produto sem registro de estoque: ${productId}`);
  }
}
