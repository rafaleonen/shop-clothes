import type { Sku } from "@/domain/value-objects/sku.vo";
import type { Money } from "@/domain/value-objects/money.vo";
import type { ProductName } from "@/domain/value-objects/product-name.vo";
import { AggregateRoot } from "@/core/aggregate-root";

export interface ProductProps {
  sku: Sku;
  name: ProductName;
  description: string;
  price: Money;
  createdAt: Date;
  updatedAt: Date;
}

export interface CreateProductProps {
  sku: Sku;
  name: ProductName;
  description: string;
  price: Money;
  now: Date;
}

export class Product extends AggregateRoot<ProductProps> {
  private constructor(id: string, props: ProductProps) {
    super(id, props);
  }

  // Não falha: nome, SKU e preço já chegam como value objects válidos.
  static create(id: string, props: CreateProductProps): Product {
    return new Product(id, {
      sku: props.sku,
      name: props.name,
      description: props.description.trim(),
      price: props.price,
      createdAt: props.now,
      updatedAt: props.now,
    });
  }

  static restore(id: string, props: ProductProps): Product {
    return new Product(id, props);
  }

  get sku(): Sku {
    return this.props.sku;
  }

  get name(): ProductName {
    return this.props.name;
  }

  get description(): string {
    return this.props.description;
  }

  get price(): Money {
    return this.props.price;
  }

  changePrice(newPrice: Money): void {
    this.props.price = newPrice;
  }

  changeDescription(newDescription: string): void {
    this.props.description = newDescription;
  }
}
