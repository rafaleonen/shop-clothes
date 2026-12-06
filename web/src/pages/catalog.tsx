import { useState } from "react";
import {
  categoryLabels,
  getProductImage,
  products,
  type ProductCategory,
} from "../shared/data/catalog";
import { FilterChip, ProductCard } from "../shared/ui";

type Filter = ProductCategory | "todos";

const filters: { value: Filter; label: string }[] = [
  { value: "todos", label: "Todos" },
  ...Object.entries(categoryLabels).map(([value, label]) => ({
    value: value as ProductCategory,
    label,
  })),
];

const priceFormatter = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL",
  maximumFractionDigits: 0,
});

export function CatalogPage() {
  const [filter, setFilter] = useState<Filter>("todos");

  const visibleProducts =
    filter === "todos"
      ? products
      : products.filter((product) => product.category === filter);

  return (
    <section className="mx-auto flex w-full max-w-360 flex-col gap-10 px-20 py-25">
      <header className="flex flex-wrap items-end justify-between gap-6">
        <div className="flex flex-col gap-3">
          <p className="font-ui text-eyebrow text-accent uppercase">Catálogo</p>
          <h1 className="font-display text-h1 text-fg">
            Mais vendidos da semana
          </h1>
        </div>

        <div role="group" aria-label="Filtrar por categoria" className="flex gap-2">
          {filters.map(({ value, label }) => (
            <FilterChip
              key={value}
              active={filter === value}
              onClick={() => setFilter(value)}
            >
              {label}
            </FilterChip>
          ))}
        </div>
      </header>

      <ul className="grid grid-cols-1 gap-x-6 gap-y-10 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {visibleProducts.map((product) => (
          <li key={product.id}>
            <ProductCard.Root className="w-full">
              <ProductCard.Media className="h-90">
                <ProductCard.Image
                  src={getProductImage(product.image)}
                  alt={product.name}
                />
                <ProductCard.Tag>{categoryLabels[product.category]}</ProductCard.Tag>
              </ProductCard.Media>
              <ProductCard.Info>
                <ProductCard.Details>
                  <ProductCard.Name>{product.name}</ProductCard.Name>
                  <ProductCard.Meta>
                    {product.colors} cores disponíveis
                  </ProductCard.Meta>
                </ProductCard.Details>
                <ProductCard.Price>
                  {priceFormatter.format(product.price)}
                </ProductCard.Price>
              </ProductCard.Info>
            </ProductCard.Root>
          </li>
        ))}
      </ul>
    </section>
  );
}
