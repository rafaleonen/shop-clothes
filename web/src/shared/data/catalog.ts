export type ProductCategory = "camisetas" | "calcas" | "tenis";

export type Product = {
  id: string;
  name: string;
  category: ProductCategory;
  /** Preço em centavos (R$ 149,00 = 14900). */
  price: number;
  colors: number;
  /** Nome do arquivo em `shared/assets/products/`. */
  image: string;
};

export const categoryLabels: Record<ProductCategory, string> = {
  camisetas: "Camisetas",
  calcas: "Calças",
  tenis: "Tênis",
};

export const products: Product[] = [
  {
    "id": "camiseta-oversized-pulse",
    "name": "Camiseta Oversized Pulse",
    "category": "camisetas",
    "price": 14900,
    "colors": 3,
    "image": "camiseta-oversized-pulse.webp"
  },
  {
    "id": "calca-cargo-orbit",
    "name": "Calça Cargo Orbit",
    "category": "calcas",
    "price": 32900,
    "colors": 3,
    "image": "calca-cargo-orbit.webp"
  },
  {
    "id": "tenis-volt-runner",
    "name": "Tênis Volt Runner",
    "category": "tenis",
    "price": 69900,
    "colors": 3,
    "image": "tenis-volt-runner.webp"
  },
  {
    "id": "camiseta-neon-grid",
    "name": "Camiseta Neon Grid",
    "category": "camisetas",
    "price": 16900,
    "colors": 3,
    "image": "camiseta-neon-grid.webp"
  },
  {
    "id": "calca-jogger-drift",
    "name": "Calça Jogger Drift",
    "category": "calcas",
    "price": 27900,
    "colors": 3,
    "image": "calca-jogger-drift.webp"
  },
  {
    "id": "tenis-night-court",
    "name": "Tênis Night Court",
    "category": "tenis",
    "price": 79900,
    "colors": 3,
    "image": "tenis-night-court.webp"
  },
  {
    "id": "camiseta-essential",
    "name": "Camiseta Essential",
    "category": "camisetas",
    "price": 11900,
    "colors": 3,
    "image": "camiseta-essential.webp"
  },
  {
    "id": "tenis-halo-low",
    "name": "Tênis Halo Low",
    "category": "tenis",
    "price": 58900,
    "colors": 3,
    "image": "tenis-halo-low.webp"
  }
];

const productImages = import.meta.glob<string>("../assets/products/*.webp", {
  eager: true,
  import: "default",
});

/** Resolve o nome do arquivo (`product.image`) para a URL gerada pelo Vite. */
export function getProductImage(fileName: string): string | undefined {
  return productImages[`../assets/products/${fileName}`];
}

/**
 * Imagem de um produto da API: a `imageUrl` dele ou, sem ela, a mockada pelo SKU
 * (o seed não grava imagem; `TENIS-VOLT-RUNNER` → `tenis-volt-runner.webp`).
 */
export function resolveProductImage(product: {
  sku: string;
  imageUrl: string | null;
}) {
  return product.imageUrl ?? getProductImage(`${product.sku.toLowerCase()}.webp`);
}
