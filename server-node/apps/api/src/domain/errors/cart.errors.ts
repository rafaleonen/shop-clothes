import { DomainError } from "@/core/error";

export class CartLineNotFoundError extends DomainError {
  readonly code = "cart_line_not_found";
  readonly kind = "not_found" as const;
  constructor(readonly productId: string) {
    super(`Produto não está no carrinho: ${productId}`);
  }
}

export class EmptyCartError extends DomainError {
  readonly code = "empty_cart";
  readonly kind = "validation" as const;
  constructor() {
    super("O carrinho está vazio");
  }
}

export class DuplicateCartLineError extends DomainError {
  readonly code = "duplicate_cart_line";
  readonly kind = "validation" as const;
  constructor(readonly productId: string) {
    super(`Produto repetido no carrinho: ${productId}`);
  }
}
