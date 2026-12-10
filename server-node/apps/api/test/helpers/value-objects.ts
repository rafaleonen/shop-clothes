import { CardLast4 } from "@/domain/value-objects/card-last4.vo";
import { CategoryName } from "@/domain/value-objects/category-name.vo";
import { ImageUrl } from "@/domain/value-objects/image-url.vo";
import { Email } from "@/domain/value-objects/email.vo";
import { Money } from "@/domain/value-objects/money.vo";
import { PersonName } from "@/domain/value-objects/person-name.vo";
import { Phone } from "@/domain/value-objects/phone.vo";
import { ProductName } from "@/domain/value-objects/product-name.vo";
import { Quantity } from "@/domain/value-objects/quantity.vo";
import { Sku } from "@/domain/value-objects/sku.vo";
import { Slug } from "@/domain/value-objects/slug.vo";
import { StockLevel } from "@/domain/value-objects/stock-level.vo";
import { expectRight } from "./either";

// Atalhos para montar value objects válidos em testes: falham o teste se o valor for inválido.
export const cardLast4 = (raw: string) => expectRight(CardLast4.of(raw));
export const money = (cents: number) => expectRight(Money.fromCents(cents));
export const quantity = (value: number) => expectRight(Quantity.of(value));
export const sku = (raw: string) => expectRight(Sku.of(raw));
export const productName = (raw: string) => expectRight(ProductName.of(raw));
export const personName = (raw: string) => expectRight(PersonName.of(raw));
export const email = (raw: string) => expectRight(Email.create(raw));
export const phone = (raw: string) => expectRight(Phone.create(raw));
export const stockLevel = (value: number) => expectRight(StockLevel.of(value));
export const categoryName = (raw: string) => expectRight(CategoryName.of(raw));
export const slug = (raw: string) => expectRight(Slug.of(raw));
export const imageUrl = (raw: string) => expectRight(ImageUrl.of(raw));
