import { Entity } from "@/core/entity";
import type { Money } from "@/domain/value-objects/money.vo";
import type { Quantity } from "@/domain/value-objects/quantity.vo";
import type { Sku } from "@/domain/value-objects/sku.vo";
import type { ProductName } from "@/domain/value-objects/product-name.vo";

export interface OrderItemProps {
  productId: string;
  productName: ProductName; // snapshot no momento da compra
  sku: Sku; // snapshot
  unitPrice: Money; // snapshot: mudar o preço do produto não altera pedidos antigos
  quantity: Quantity;
}

export class OrderItem extends Entity<OrderItemProps> {
  private constructor(id: string, props: OrderItemProps) {
    super(id, props);
  }

  // Não falha: todos os campos já chegam como value objects válidos.
  static create(id: string, props: OrderItemProps): OrderItem {
    return new OrderItem(id, props);
  }

  /** Reconstrói a partir do banco, sem validar. */
  static restore(id: string, props: OrderItemProps): OrderItem {
    return new OrderItem(id, props);
  }

  get productId(): string {
    return this.props.productId;
  }

  get productName(): ProductName {
    return this.props.productName;
  }

  get sku(): Sku {
    return this.props.sku;
  }

  get unitPrice(): Money {
    return this.props.unitPrice;
  }

  get quantity(): Quantity {
    return this.props.quantity;
  }

  /** Calculado: não fica guardado, então nunca diverge de preço × quantidade. */
  get subtotal(): Money {
    return this.props.unitPrice.multiply(this.props.quantity);
  }
}
