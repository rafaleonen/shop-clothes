import { products, type Product } from "./catalog";
import { stockItems } from "./admin-stock";

export type AdminProduct = Product & {
  /** Unidades físicas em estoque (dados ilustrativos). */
  stock: number;
};

const onHandByProduct = new Map(
  stockItems.map((item) => [item.product.id, item.onHand]),
);

export const adminProducts: AdminProduct[] = products.map((product) => ({
  ...product,
  stock: onHandByProduct.get(product.id) ?? 0,
}));
