import { CreditCard, Lock, Trash2 } from "lucide-react";
import { useState } from "react";
import { useNavigate } from "react-router";
import { cartItems as initialItems, testCards } from "../shared/data/cart";
import {
  categoryLabels,
  getProductImage,
  products,
} from "../shared/data/catalog";
import { formatPrice } from "../shared/lib/format";
import { Button, ButtonIcon, QuantityStepper, Select } from "../shared/ui";

const productsById = new Map(products.map((product) => [product.id, product]));

export function CartPage() {
  const navigate = useNavigate();
  const [items, setItems] = useState(initialItems);
  const [cardId, setCardId] = useState(testCards[0].id);

  const lines = items.flatMap((item) => {
    const product = productsById.get(item.productId);
    return product ? [{ ...item, product }] : [];
  });

  const itemCount = lines.reduce((sum, line) => sum + line.quantity, 0);
  const subtotal = lines.reduce(
    (sum, line) => sum + line.product.price * line.quantity,
    0,
  );

  function updateQuantity(id: string, quantity: number) {
    setItems((current) =>
      current.map((item) => (item.id === id ? { ...item, quantity } : item)),
    );
  }

  function removeItem(id: string) {
    setItems((current) => current.filter((item) => item.id !== id));
  }

  return (
    <section className="mx-auto flex w-full max-w-360 flex-col gap-9 px-6 pt-18 pb-55 md:px-20 xl:px-60">
      <header className="flex items-end justify-between gap-6">
        <div className="flex flex-col gap-2.5">
          <p className="font-ui text-eyebrow text-accent uppercase">Carrinho</p>
          <h1 className="font-display text-h1 text-fg">Seu carrinho</h1>
        </div>
        <p className="font-ui text-sm text-muted">
          {itemCount} {itemCount === 1 ? "item" : "itens"}
        </p>
      </header>

      {lines.length === 0 ? (
        <div className="flex flex-col items-start gap-6 border-t border-border pt-9">
          <p className="font-sans text-body-lg text-text-secondary">
            Seu carrinho está vazio.
          </p>
          <Button size="sm" onClick={() => navigate("/catalog")}>
            Ver produtos
          </Button>
        </div>
      ) : (
        <>
          <ul className="flex flex-col border-t border-border">
            {lines.map(({ id, product, color, size, quantity }) => (
              <li
                key={id}
                className="flex items-center gap-6 border-b border-border py-6"
              >
                <img
                  src={getProductImage(product.image)}
                  alt={product.name}
                  className="size-24 shrink-0 rounded-lg object-cover"
                />
                <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                  <h2 className="truncate font-display text-xl font-semibold text-fg">
                    {product.name}
                  </h2>
                  <p className="font-ui text-caption text-muted">
                    {categoryLabels[product.category]} · {color} · {size}
                  </p>
                </div>

                <QuantityStepper.Root
                  value={quantity}
                  onValueChange={(value) => updateQuantity(id, value)}
                  max={10}
                >
                  <QuantityStepper.Decrement />
                  <QuantityStepper.Value />
                  <QuantityStepper.Increment />
                </QuantityStepper.Root>

                <span className="w-30 shrink-0 text-right font-display text-xl font-bold text-fg">
                  {formatPrice(product.price * quantity)}
                </span>

                <button
                  type="button"
                  aria-label={`Remover ${product.name}`}
                  onClick={() => removeItem(id)}
                  className="cursor-pointer text-muted outline-none hover:text-fg focus-visible:ring-2 focus-visible:ring-accent/60"
                >
                  <Trash2 aria-hidden className="size-4.5" />
                </button>
              </li>
            ))}
          </ul>

          <dl className="flex w-full max-w-90 flex-col gap-3 self-end">
            <div className="flex justify-between font-sans text-[15px]">
              <dt className="text-muted">Subtotal</dt>
              <dd className="font-semibold text-fg">{formatPrice(subtotal)}</dd>
            </div>
            <div className="flex justify-between font-sans text-[15px]">
              <dt className="text-muted">Frete</dt>
              <dd className="font-semibold text-fg">Grátis</dd>
            </div>
            <div className="flex items-center justify-between border-t border-border pt-3 font-display text-fg">
              <dt className="text-lg font-semibold">Total</dt>
              <dd className="text-h2 tracking-normal">
                {formatPrice(subtotal)}
              </dd>
            </div>
          </dl>

          <div className="flex flex-wrap items-end justify-end gap-3">
            <Select.Field className="w-full max-w-105">
              <Select.Label htmlFor="test-card">Cartão de teste</Select.Label>
              <Select.Root value={cardId} onValueChange={setCardId}>
                <Select.Trigger
                  id="test-card"
                  icon={<CreditCard />}
                  className="p-3.5 text-sm"
                >
                  <Select.Value />
                </Select.Trigger>
                <Select.Content>
                  {testCards.map((card) => (
                    <Select.Item key={card.id} value={card.id} tone={card.tone}>
                      {card.label}
                    </Select.Item>
                  ))}
                </Select.Content>
              </Select.Root>
            </Select.Field>

            <Button className="rounded px-10 py-3.75 text-[15px]">
              Comprar
              <ButtonIcon size="sm">
                <Lock />
              </ButtonIcon>
            </Button>
          </div>
        </>
      )}
    </section>
  );
}
