import { DomainError } from "@/core/error";

export class ProductNotFoundError extends DomainError {
  readonly code = "product_not_found";
  readonly kind = "not_found" as const;
  constructor(productId: string) {
    super(`Produto não encontrado: ${productId}`);
  }
}

export class ProductUnavailableError extends DomainError {
  readonly code = "product_unavailable";
  readonly kind = "conflict" as const;
  constructor(productId: string) {
    super(`Produto indisponível: ${productId}`);
  }
}

export class SkuAlreadyInUseError extends DomainError {
  readonly code = "sku_already_in_use";
  readonly kind = "conflict" as const;
  constructor(sku: string) {
    super(`SKU já está em uso: ${sku}`);
  }
}
