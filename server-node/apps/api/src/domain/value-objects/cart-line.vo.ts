import { ValueObject } from "@/core/value-object";
import type { Quantity } from "./quantity.vo";

interface CartLineProps {
  productId: string;
  quantity: Quantity;
}

/**
 * Uma linha do carrinho: produto e quantidade. Sem preço: o preço é copiado
 * do produto só no checkout, quando a linha vira um OrderItem.
 */
export class CartLine extends ValueObject<CartLineProps> {
  private constructor(props: CartLineProps) {
    super(props);
  }

  // Não falha: productId vem validado da borda (Zod) e Quantity já é válida.
  static create(productId: string, quantity: Quantity): CartLine {
    return new CartLine({ productId, quantity });
  }

  get productId(): string {
    return this.props.productId;
  }

  get quantity(): Quantity {
    return this.props.quantity;
  }

  withQuantity(quantity: Quantity): CartLine {
    return new CartLine({ productId: this.productId, quantity });
  }
}
