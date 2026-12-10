import type { Sku } from "@/domain/value-objects/sku.vo";
import type { Money } from "@/domain/value-objects/money.vo";
import type { ProductName } from "@/domain/value-objects/product-name.vo";
import type { ImageUrl } from "@/domain/value-objects/image-url.vo";
import { AggregateRoot } from "@/core/aggregate-root";

export interface ProductProps {
  categoryId: string;
  sku: Sku;
  name: ProductName;
  description: string;
  price: Money;
  imageUrl: ImageUrl | null; // null: produto sem imagem
  active: boolean; // inativo: continua no banco (pedidos antigos), mas não pode ser comprado
  createdAt: Date;
  updatedAt: Date;
}

export interface CreateProductProps {
  categoryId: string; // a categoria precisa existir: o caso de uso confere antes
  sku: Sku;
  name: ProductName;
  description: string;
  price: Money;
  imageUrl?: ImageUrl | null; // a imagem pode vir depois (changeImage)
  now: Date;
}

export class Product extends AggregateRoot<ProductProps> {
  private constructor(id: string, props: ProductProps) {
    super(id, props);
  }

  // Não falha: nome, SKU e preço já chegam como value objects válidos.
  static create(id: string, props: CreateProductProps): Product {
    return new Product(id, {
      categoryId: props.categoryId,
      sku: props.sku,
      name: props.name,
      description: props.description.trim(),
      price: props.price,
      imageUrl: props.imageUrl ?? null,
      active: true,
      createdAt: props.now,
      updatedAt: props.now,
    });
  }

  static restore(id: string, props: ProductProps): Product {
    return new Product(id, props);
  }

  get categoryId(): string {
    return this.props.categoryId;
  }

  /** Move o produto para outra categoria (que o caso de uso já confirmou existir). */
  changeCategory(categoryId: string, now: Date): void {
    this.props.categoryId = categoryId;
    this.touch(now);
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

  get imageUrl(): ImageUrl | null {
    return this.props.imageUrl;
  }

  get isActive(): boolean {
    return this.props.active;
  }

  get createdAt(): Date {
    return this.props.createdAt;
  }

  get updatedAt(): Date {
    return this.props.updatedAt;
  }

  /** Idempotente: se já estava ativo, nada muda (nem o updatedAt). */
  activate(now: Date): void {
    if (this.props.active) return;
    this.props.active = true;
    this.touch(now);
  }

  /** Idempotente. Tira o produto de venda sem apagar o histórico. */
  deactivate(now: Date): void {
    if (!this.props.active) return;
    this.props.active = false;
    this.touch(now);
  }

  /** O SKU não muda: é a identidade do item nos pedidos (snapshot) e no estoque. */
  rename(newName: ProductName, now: Date): void {
    this.props.name = newName;
    this.touch(now);
  }

  changePrice(newPrice: Money, now: Date): void {
    this.props.price = newPrice;
    this.touch(now);
  }

  changeDescription(newDescription: string, now: Date): void {
    this.props.description = newDescription;
    this.touch(now);
  }

  /** Troca a imagem; `null` remove. Idempotente: a mesma URL não muda nada (nem o updatedAt). */
  changeImage(newImageUrl: ImageUrl | null, now: Date): void {
    const current = this.props.imageUrl;
    const same =
      current === null || newImageUrl === null
        ? current === newImageUrl
        : current.equals(newImageUrl);
    if (same) return;
    this.props.imageUrl = newImageUrl;
    this.touch(now);
  }

  /** Registra quando o produto mudou pela última vez. `now` vem de fora (testes determinísticos). */
  private touch(now: Date): void {
    this.props.updatedAt = now;
  }
}
