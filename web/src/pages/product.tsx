import {
  CircleAlert,
  ImageOff,
  RefreshCw,
  ShoppingCart,
  Truck,
} from "lucide-react";
import { useState } from "react";
import { Link, useParams } from "react-router";
import { useRouterLink } from "../components/layout/use-router-link";
import { useAddCartItem } from "../requests/cart";
import { useCategory } from "../requests/categories";
import { useSession } from "../requests/sessions";
import { useProduct, type CatalogProduct } from "../requests/products";
import { resolveProductImage } from "../shared/data/catalog";
import { isApiError } from "../shared/api";
import { formatPrice } from "../shared/lib/format";
import { cn } from "../shared/lib/tv";
import { Breadcrumb, Button, ButtonIcon, QuantityStepper } from "../shared/ui";
import { NotFoundPage } from "./not-found";

const INSTALLMENTS = 10;
/** Teto do seletor de quantidade; o estoque de verdade é conferido no checkout. */
const MAX_QUANTITY = 99;

const perks = [
  { icon: Truck, label: "Frete grátis acima de R$ 299" },
  { icon: RefreshCw, label: "Troca em 30 dias" },
];

/** Detalhes do produto (`/products/:id`). Sem estoque, a compra fica desabilitada. */
export function ProductPage() {
  const { id = "" } = useParams();
  const product = useProduct(id);

  if (product.isPending) return <ProductSkeleton />;

  if (product.isError) {
    // Id malformado (400) ou inexistente (404): mesma tela de "não encontrado".
    const status = isApiError(product.error) ? product.error.status : 0;
    if (status === 400 || status === 404) return <NotFoundPage />;
    return (
      <section className="mx-auto flex min-h-120 w-full max-w-360 flex-col items-center justify-center gap-4 px-20 py-25 text-center">
        <h1 className="font-display text-h2 text-fg">
          Não foi possível carregar o produto
        </h1>
        <p className="font-ui text-caption text-muted">
          {product.error.message}
        </p>
        <Button variant="secondary" size="sm" onClick={() => product.refetch()}>
          Tentar de novo
        </Button>
      </section>
    );
  }

  return <ProductDetails key={product.data.id} product={product.data} />;
}

function ProductDetails({ product }: { product: CatalogProduct }) {
  const { data: category } = useCategory(product.categoryId);
  const catalogLink = useRouterLink("/catalog");
  const categoryLink = useRouterLink(`/catalog?category=${product.categoryId}`);
  const image = resolveProductImage(product);
  const available = product.inStock;

  return (
    <section className="mx-auto flex w-full max-w-360 flex-col gap-8 px-20 pt-10 pb-25">
      <Breadcrumb.Root>
        <Breadcrumb.Item>
          <Breadcrumb.Link href={catalogLink.href} onClick={catalogLink.onClick}>
            Produtos
          </Breadcrumb.Link>
        </Breadcrumb.Item>
        {category && (
          <>
            <Breadcrumb.Separator />
            <Breadcrumb.Item>
              <Breadcrumb.Link
                href={categoryLink.href}
                onClick={categoryLink.onClick}
              >
                {category.name}
              </Breadcrumb.Link>
            </Breadcrumb.Item>
          </>
        )}
        <Breadcrumb.Separator />
        <Breadcrumb.Item>
          <Breadcrumb.Page className="text-fg">{product.name}</Breadcrumb.Page>
        </Breadcrumb.Item>
      </Breadcrumb.Root>

      <div className="flex flex-col gap-20 lg:flex-row">
        <div
          className={cn(
            "aspect-square w-full shrink-0 overflow-hidden rounded-lg bg-surface shadow-[0_2px_4px_#00000008,0_12px_32px_#0000000f] lg:w-170",
            !available && "opacity-45",
          )}
        >
          {image ? (
            <img src={image} alt={product.name} className="size-full object-cover" />
          ) : (
            <div className="flex size-full items-center justify-center text-muted">
              <ImageOff aria-hidden className="size-10" />
              <span className="sr-only">Produto sem imagem</span>
            </div>
          )}
        </div>

        <div className="flex min-w-0 flex-1 flex-col gap-7 pt-6">
          <div className="flex flex-col gap-3.5">
            {category && (
              <p className="font-ui text-eyebrow text-accent uppercase">
                {category.name}
              </p>
            )}
            <h1 className="font-display text-[56px] leading-none font-bold tracking-[-2px] text-fg">
              {product.name}
            </h1>
            <p className="font-display text-[32px] font-bold text-fg">
              {formatPrice(product.priceCents)}
            </p>
            <p className="font-ui text-sm text-muted">
              ou {INSTALLMENTS}x de{" "}
              {formatPrice(Math.round(product.priceCents / INSTALLMENTS))} sem
              juros
            </p>
          </div>

          <p className="font-sans text-[17px] leading-[1.6] text-text-secondary">
            {product.description}
          </p>

          <div className="flex items-center gap-2 border-y border-border py-5">
            <span
              aria-hidden
              className={cn(
                "size-2 rounded-full",
                available ? "bg-entregue" : "bg-falhou",
              )}
            />
            <span
              className={cn(
                "font-sans text-[15px] font-semibold",
                available ? "text-entregue" : "text-falhou",
              )}
            >
              {available ? "Em estoque" : "Produto indisponível"}
            </span>
          </div>

          {available ? (
            <AddToCart productId={product.id} />
          ) : (
            <div className="flex flex-col gap-3">
              <div
                role="status"
                className="flex gap-3 rounded-lg border border-danger/25 bg-danger/8 px-4.5 py-4"
              >
                <CircleAlert aria-hidden className="size-5 shrink-0 text-falhou" />
                <div className="flex flex-col gap-1">
                  <p className="font-sans text-[15px] font-bold text-fg">
                    Este produto está esgotado no momento
                  </p>
                  <p className="font-ui text-[13px] text-text-secondary">
                    Compra e carrinho estão desabilitados até a reposição do
                    estoque.
                  </p>
                </div>
              </div>
              <Button disabled className="w-full">
                Adicionar ao carrinho
              </Button>
            </div>
          )}

          <ul className="flex flex-wrap gap-8 pt-2">
            {perks.map(({ icon: Icon, label }) => (
              <li
                key={label}
                className="flex items-center gap-2 font-ui text-[13px] text-muted"
              >
                <Icon aria-hidden className="size-4" />
                {label}
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}

function AddToCart({ productId }: { productId: string }) {
  const [quantity, setQuantity] = useState(1);
  const session = useSession("store");
  const addItem = useAddCartItem();

  // Só habilita com alguém logado na loja (a API exige o token `store`).
  const loggedIn = Boolean(session.data);
  const locked = !loggedIn ? { disabled: true } : {};

  const errorMessage = !addItem.isError
    ? null
    : isApiError(addItem.error) && addItem.error.status === 401
      ? "Sua sessão expirou. Entre de novo, no topo da página, para continuar."
      : addItem.error.message;

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center gap-3">
        <QuantityStepper.Root
          variant="large"
          value={quantity}
          onValueChange={setQuantity}
          max={MAX_QUANTITY}
        >
          <QuantityStepper.Decrement {...locked} />
          <QuantityStepper.Value />
          <QuantityStepper.Increment {...locked} />
        </QuantityStepper.Root>
        <Button
          className="flex-1"
          disabled={!loggedIn || addItem.isPending}
          aria-describedby={loggedIn ? undefined : "add-to-cart-login-hint"}
          onClick={() => addItem.mutate({ productId, quantity })}
        >
          {!loggedIn
            ? "Entre para comprar"
            : addItem.isPending
              ? "Adicionando…"
              : "Adicionar ao carrinho"}
          <ButtonIcon>
            <ShoppingCart />
          </ButtonIcon>
        </Button>
      </div>

      {!loggedIn && !session.isPending && (
        <p id="add-to-cart-login-hint" className="font-ui text-[13px] text-muted">
          Selecione um usuário e clique em <strong className="text-text-secondary">Logar</strong>,
          no topo da página, para adicionar ao carrinho.
        </p>
      )}

      <p role="status" className="font-ui text-[13px] empty:hidden">
        {addItem.isSuccess && (
          <span className="text-entregue">
            Adicionado ao carrinho.{" "}
            <Link to="/cart" className="underline underline-offset-2 hover:text-fg">
              Ver carrinho
            </Link>
          </span>
        )}
        {errorMessage && <span className="text-falhou">{errorMessage}</span>}
      </p>
    </div>
  );
}

function ProductSkeleton() {
  return (
    <section
      aria-busy
      aria-label="Carregando produto"
      className="mx-auto flex w-full max-w-360 flex-col gap-8 px-20 pt-10 pb-25"
    >
      <div className="h-4 w-64 animate-pulse rounded bg-surface" />
      <div className="flex flex-col gap-20 lg:flex-row">
        <div className="aspect-square w-full shrink-0 animate-pulse rounded-lg bg-surface lg:w-170" />
        <div className="flex flex-1 flex-col gap-4 pt-6">
          {["w-40", "w-3/4", "w-32", "w-full", "w-full", "w-2/3"].map(
            (width, index) => (
              <div
                key={index}
                className={cn("h-6 animate-pulse rounded bg-surface", width)}
              />
            ),
          )}
        </div>
      </div>
    </section>
  );
}
