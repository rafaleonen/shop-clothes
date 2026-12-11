import { CreditCard, ImageOff, Lock, Trash2 } from "lucide-react";
import { useRef, useState, type ReactNode } from "react";
import { useNavigate } from "react-router";
import { useCart, useCartEditor, type CartItem } from "../requests/cart";
import { useCategories } from "../requests/categories";
import { usePlaceOrder } from "../requests/orders";
import { useProductsByIds, type CatalogProduct } from "../requests/products";
import { useSession } from "../requests/sessions";
import { isApiError } from "../shared/api";
import { testCards } from "../shared/data/cart";
import { resolveProductImage } from "../shared/data/catalog";
import { formatPrice } from "../shared/lib/format";
import { Button, ButtonIcon, QuantityStepper, Select } from "../shared/ui";

/** Mesmo limite do "Adicionar ao carrinho" na página de produto. */
const MAX_QUANTITY = 99;

/** Carrinho do usuário logado na loja. Precisa de sessão: a API exige o token `store`. */
export function CartPage() {
  const session = useSession("store");

  if (session.isPending) {
    return (
      <CartShell>
        <CartSkeleton />
      </CartShell>
    );
  }

  if (!session.data) {
    return (
      <CartShell>
        <div className="flex flex-col items-start gap-3 border-t border-border pt-9">
          <p className="font-sans text-body-lg text-text-secondary">
            Entre para ver seu carrinho.
          </p>
          <p className="font-ui text-[13px] text-muted">
            Selecione um usuário e clique em{" "}
            <strong className="text-text-secondary">Logar</strong>, no topo da
            página.
          </p>
        </div>
      </CartShell>
    );
  }

  return <CartContent />;
}

function CartShell({
  itemCount,
  children,
}: {
  itemCount?: number;
  children: ReactNode;
}) {
  return (
    <section className="mx-auto flex w-full max-w-360 flex-col gap-9 px-6 pt-18 pb-55 md:px-20 xl:px-60">
      <header className="flex items-end justify-between gap-6">
        <div className="flex flex-col gap-2.5">
          <p className="font-ui text-eyebrow text-accent uppercase">Carrinho</p>
          <h1 className="font-display text-h1 text-fg">Seu carrinho</h1>
        </div>
        {itemCount !== undefined && (
          <p className="font-ui text-sm text-muted">
            {itemCount} {itemCount === 1 ? "item" : "itens"}
          </p>
        )}
      </header>
      {children}
    </section>
  );
}

function CartSkeleton() {
  return (
    <ul
      aria-busy
      aria-label="Carregando carrinho"
      className="flex flex-col border-t border-border"
    >
      {Array.from({ length: 2 }, (_, index) => (
        <LineSkeleton key={index} />
      ))}
    </ul>
  );
}

function LineSkeleton() {
  return (
    <li className="flex items-center gap-6 border-b border-border py-6">
      <div className="size-24 shrink-0 animate-pulse rounded-lg bg-surface" />
      <div className="h-5 w-1/3 animate-pulse rounded bg-surface" />
    </li>
  );
}

function orderErrorMessage(error: Error) {
  if (isApiError(error)) {
    if (error.status === 409) {
      return "Algum produto não tem estoque suficiente. Ajuste as quantidades e tente de novo.";
    }
    if (error.status === 404) {
      return "Um dos produtos saiu do catálogo. Remova-o e tente de novo.";
    }
    if (error.status === 503) {
      return "O sistema está ocupado. Tente de novo em instantes.";
    }
  }
  return error.message;
}

function CartContent() {
  const navigate = useNavigate();
  const cart = useCart();
  const editor = useCartEditor();
  const placeOrder = usePlaceOrder();
  const categories = useCategories();
  const [cardId, setCardId] = useState(testCards[0].id);
  const [syncing, setSyncing] = useState(false);
  // Uma chave por tentativa de compra: repetir (ex.: 503) reusa; mudar o carrinho troca.
  const idempotencyKey = useRef<string | null>(null);

  const items = cart.data?.items ?? [];
  const products = useProductsByIds(items.map((item) => item.productId));

  if (cart.isPending) {
    return (
      <CartShell>
        <CartSkeleton />
      </CartShell>
    );
  }

  if (cart.isError) {
    return (
      <CartShell>
        <div className="flex flex-col items-start gap-4 border-t border-border pt-9">
          <p className="font-sans text-body text-text-secondary">
            Não foi possível carregar o carrinho.
          </p>
          <Button variant="secondary" size="sm" onClick={() => cart.refetch()}>
            Tentar de novo
          </Button>
        </div>
      </CartShell>
    );
  }

  const categoryNames = new Map(
    (categories.data ?? []).map((category) => [category.id, category.name]),
  );
  const subtotal = items.reduce((sum, item, index) => {
    const product = products[index]?.data;
    return product ? sum + product.priceCents * item.quantity : sum;
  }, 0);
  const allLoaded = products.every((product) => product.isSuccess);
  const buying = syncing || placeOrder.isPending;

  function edit(change: () => void) {
    idempotencyKey.current = null;
    placeOrder.reset();
    change();
  }

  async function handleBuy() {
    placeOrder.reset();
    // Cliques ainda no debounce precisam chegar à API antes do pedido.
    setSyncing(true);
    const synced = await editor.flush();
    setSyncing(false);
    if (!synced) return;

    idempotencyKey.current ??= crypto.randomUUID();
    placeOrder.mutate(
      { cardLast4: cardId, idempotencyKey: idempotencyKey.current },
      { onSuccess: () => navigate("/orders") },
    );
  }

  return (
    <CartShell itemCount={cart.data.totalQuantity}>
      {items.length === 0 ? (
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
            {items.map((item, index) => {
              const product = products[index];
              if (!product || product.isPending) {
                return <LineSkeleton key={item.productId} />;
              }
              return (
                <CartLine
                  key={item.productId}
                  item={item}
                  product={product.data}
                  categoryName={
                    product.data
                      ? categoryNames.get(product.data.categoryId)
                      : undefined
                  }
                  onQuantityChange={(quantity) =>
                    edit(() => editor.setQuantity(item.productId, quantity))
                  }
                  onRemove={() => edit(() => editor.removeItem(item.productId))}
                />
              );
            })}
          </ul>

          {editor.error && (
            <p role="alert" className="font-ui text-[13px] text-falhou">
              Não foi possível atualizar o carrinho: {editor.error.message}. As
              quantidades voltaram ao que está salvo.
            </p>
          )}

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

          <div className="flex flex-col items-end gap-3">
            <div className="flex flex-wrap items-end justify-end gap-3">
              <Select.Field className="w-full max-w-105">
                <Select.Label htmlFor="test-card">Cartão de teste</Select.Label>
                <Select.Root
                  value={cardId}
                  onValueChange={(value) => edit(() => setCardId(value))}
                  disabled={buying}
                >
                  <Select.Trigger
                    id="test-card"
                    icon={<CreditCard />}
                    className="p-3.5 text-sm"
                  >
                    <Select.Value />
                  </Select.Trigger>
                  <Select.Content>
                    {testCards.map((card) => (
                      <Select.Item
                        key={card.id}
                        value={card.id}
                        tone={card.tone}
                      >
                        {card.label}
                      </Select.Item>
                    ))}
                  </Select.Content>
                </Select.Root>
              </Select.Field>

              <Button
                className="rounded px-10 py-3.75 text-[15px]"
                disabled={!allLoaded || buying}
                onClick={handleBuy}
              >
                {buying ? "Comprando…" : "Comprar"}
                <ButtonIcon size="sm">
                  <Lock />
                </ButtonIcon>
              </Button>
            </div>
            {placeOrder.isError && (
              <p role="alert" className="font-ui text-[13px] text-falhou">
                {orderErrorMessage(placeOrder.error)}
              </p>
            )}
          </div>
        </>
      )}
    </CartShell>
  );
}

function CartLine({
  item,
  product,
  categoryName,
  onQuantityChange,
  onRemove,
}: {
  item: CartItem;
  /** `undefined`: o produto não carregou (ex.: saiu do catálogo). */
  product: CatalogProduct | undefined;
  categoryName: string | undefined;
  onQuantityChange: (quantity: number) => void;
  onRemove: () => void;
}) {
  const name = product?.name ?? "Produto indisponível";
  const image = product ? resolveProductImage(product) : undefined;

  return (
    <li className="flex items-center gap-6 border-b border-border py-6">
      {image ? (
        <img
          src={image}
          alt={name}
          className="size-24 shrink-0 rounded-lg object-cover"
        />
      ) : (
        <div className="flex size-24 shrink-0 items-center justify-center rounded-lg bg-surface text-muted">
          <ImageOff aria-hidden className="size-6" />
        </div>
      )}
      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
        <h2 className="truncate font-display text-xl font-semibold text-fg">
          {name}
        </h2>
        <p className="font-ui text-caption text-muted">
          {product ? (categoryName ?? product.sku) : "Remova para continuar"}
          {product && !product.inStock && (
            <span className="text-falhou"> · Esgotado</span>
          )}
        </p>
      </div>

      {product && (
        <>
          <QuantityStepper.Root
            value={item.quantity}
            onValueChange={onQuantityChange}
            max={MAX_QUANTITY}
          >
            <QuantityStepper.Decrement />
            <QuantityStepper.Value />
            <QuantityStepper.Increment />
          </QuantityStepper.Root>

          <span className="w-30 shrink-0 text-right font-display text-xl font-bold text-fg">
            {formatPrice(product.priceCents * item.quantity)}
          </span>
        </>
      )}

      <button
        type="button"
        aria-label={`Remover ${name}`}
        onClick={onRemove}
        className="cursor-pointer text-muted outline-none hover:text-fg focus-visible:ring-2 focus-visible:ring-accent/60"
      >
        <Trash2 aria-hidden className="size-4.5" />
      </button>
    </li>
  );
}
