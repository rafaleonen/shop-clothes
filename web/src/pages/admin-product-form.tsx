import { Check } from "lucide-react";
import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router";
import { useRouterLink } from "../components/layout/use-router-link";
import { stockItems, type StockItem } from "../shared/data/admin-stock";
import {
  categoryLabels,
  getProductImage,
  type ProductCategory,
} from "../shared/data/catalog";
import {
  Breadcrumb,
  Button,
  ButtonIcon,
  Dropzone,
  Field,
  FormCard,
  ImageSlot,
  Input,
  Select,
  Switch,
  Textarea,
} from "../shared/ui";

const NEW_PRODUCT_ID = "new";
const PRODUCTS_PATH = "/admin/products";

const categories = Object.entries(categoryLabels) as [ProductCategory, string][];

/** Centavos → texto do campo de preço: `14900` → `149,00`. */
function centsToInput(cents: number) {
  return (cents / 100).toFixed(2).replace(".", ",");
}

/** Imagem escolhida no dropzone (object URL) ou a atual do produto. */
function useImagePreview(initialUrl: string | undefined) {
  const [fileUrl, setFileUrl] = useState<string | null>(null);
  const [removed, setRemoved] = useState(false);

  // Libera o object URL anterior ao trocar de arquivo e ao desmontar.
  useEffect(() => {
    if (!fileUrl) return;
    return () => URL.revokeObjectURL(fileUrl);
  }, [fileUrl]);

  const preview = fileUrl ?? (removed ? undefined : initialUrl);

  return {
    preview,
    select: (file: File) => {
      setFileUrl(URL.createObjectURL(file));
      setRemoved(false);
    },
    remove: () => {
      setFileUrl(null);
      setRemoved(true);
    },
  };
}

function ProductForm({ item }: { item?: StockItem }) {
  const navigate = useNavigate();
  const productsLink = useRouterLink(PRODUCTS_PATH);
  const product = item?.product;
  const image = useImagePreview(
    product ? getProductImage(product.image) : undefined,
  );
  const [published, setPublished] = useState(true);

  const isNew = !item;
  const pageTitle = isNew ? "Cadastrar produto" : "Editar produto";

  return (
    <>
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-2">
          <Breadcrumb.Root>
            <Breadcrumb.Item>
              <Breadcrumb.Link
                href={productsLink.href}
                onClick={productsLink.onClick}
              >
                Produtos
              </Breadcrumb.Link>
            </Breadcrumb.Item>
            <Breadcrumb.Separator />
            <Breadcrumb.Item>
              <Breadcrumb.Page>
                {product ? product.name : "Novo produto"}
              </Breadcrumb.Page>
            </Breadcrumb.Item>
          </Breadcrumb.Root>
          <h1 className="font-display text-h2 text-fg">{pageTitle}</h1>
        </div>
        <div className="flex items-center gap-3">
          <Button
            size="sm"
            variant="secondary"
            onClick={() => navigate(PRODUCTS_PATH)}
          >
            Cancelar
          </Button>
          <Button size="sm" title="Em breve">
            <ButtonIcon size="sm">
              <Check />
            </ButtonIcon>
            Salvar produto
          </Button>
        </div>
      </header>

      <div className="flex flex-col gap-6 lg:flex-row lg:items-start">
        <div className="flex min-w-0 flex-1 flex-col gap-6">
          <FormCard.Root>
            <FormCard.Header>
              <FormCard.Title>Informações básicas</FormCard.Title>
              <FormCard.Description>
                Como o produto aparece no catálogo.
              </FormCard.Description>
            </FormCard.Header>

            <Field.Root required>
              <Field.Label>Nome do produto</Field.Label>
              <Input.Root>
                <Input.Control
                  name="name"
                  placeholder="Ex.: Tênis Volt Runner"
                  defaultValue={product?.name}
                />
              </Input.Root>
            </Field.Root>

            <Field.Root>
              <Field.Label>Descrição</Field.Label>
              <Textarea
                name="description"
                maxLength={500}
                placeholder="Materiais, caimento e detalhes que ajudam na compra."
              />
              <Field.Hint>Até 500 caracteres.</Field.Hint>
            </Field.Root>

            <div className="grid gap-4 sm:grid-cols-2">
              <Field.Root required>
                <Field.Label>Categoria</Field.Label>
                <Select.Root name="category" defaultValue={product?.category}>
                  <Select.Trigger variant="field">
                    <Select.Value placeholder="Selecione uma categoria" />
                  </Select.Trigger>
                  <Select.Content>
                    {categories.map(([value, label]) => (
                      <Select.Item key={value} value={value}>
                        {label}
                      </Select.Item>
                    ))}
                  </Select.Content>
                </Select.Root>
              </Field.Root>

              <Field.Root required>
                <Field.Label>SKU</Field.Label>
                <Input.Root>
                  <Input.Control
                    name="sku"
                    placeholder="Ex.: SL-TEN-VOL-BR"
                    autoCapitalize="characters"
                    spellCheck={false}
                    defaultValue={item?.sku}
                    className="font-mono placeholder:font-sans"
                  />
                </Input.Root>
              </Field.Root>
            </div>
          </FormCard.Root>

          <FormCard.Root>
            <FormCard.Header>
              <FormCard.Title>Preço e estoque</FormCard.Title>
            </FormCard.Header>

            <div className="grid gap-4 sm:grid-cols-3">
              <Field.Root required>
                <Field.Label>Preço</Field.Label>
                <Input.Root>
                  <Input.Prefix>R$</Input.Prefix>
                  <Input.Control
                    name="price"
                    inputMode="decimal"
                    placeholder="0,00"
                    defaultValue={
                      product ? centsToInput(product.price) : undefined
                    }
                  />
                </Input.Root>
              </Field.Root>

              <Field.Root>
                <Field.Label>Estoque inicial</Field.Label>
                <Input.Root>
                  <Input.Control
                    name="stock"
                    type="number"
                    min={0}
                    inputMode="numeric"
                    placeholder="0"
                    defaultValue={item?.onHand}
                  />
                </Input.Root>
                <Field.Hint>Unidades disponíveis</Field.Hint>
              </Field.Root>

              <Field.Root>
                <Field.Label>Estoque mínimo</Field.Label>
                <Input.Root>
                  <Input.Control
                    name="minimum"
                    type="number"
                    min={0}
                    inputMode="numeric"
                    placeholder="0"
                    defaultValue={item?.minimum}
                  />
                </Input.Root>
                <Field.Hint>Alerta abaixo deste valor</Field.Hint>
              </Field.Root>
            </div>
          </FormCard.Root>
        </div>

        <div className="flex w-full flex-col gap-6 lg:w-85 lg:shrink-0">
          <FormCard.Root>
            <FormCard.Header>
              <FormCard.Title>Imagem</FormCard.Title>
              <FormCard.Description>
                PNG ou JPG, mínimo 1000×1000px.
              </FormCard.Description>
            </FormCard.Header>

            {image.preview ? (
              <ImageSlot.Root className="h-55 w-full">
                <ImageSlot.Image
                  src={image.preview}
                  alt={product ? `Imagem de ${product.name}` : "Imagem escolhida"}
                />
                <ImageSlot.Remove onClick={image.remove} />
              </ImageSlot.Root>
            ) : (
              <Dropzone.Root
                accept="image/png,image/jpeg"
                onFiles={([file]) => image.select(file)}
                className="h-55"
              >
                <Dropzone.Icon />
                <Dropzone.Title>Arraste a imagem aqui</Dropzone.Title>
                <Dropzone.Description>ou clique para selecionar</Dropzone.Description>
              </Dropzone.Root>
            )}
          </FormCard.Root>

          <FormCard.Root>
            <FormCard.Header>
              <FormCard.Title>Visibilidade</FormCard.Title>
            </FormCard.Header>

            <div className="flex items-center justify-between gap-3">
              <div className="flex flex-col gap-1">
                <label
                  htmlFor="product-published"
                  className="font-sans text-sm font-semibold text-fg"
                >
                  Publicar na loja
                </label>
                <p
                  id="product-published-hint"
                  className="font-ui text-xs text-muted"
                >
                  Fica visível no catálogo após salvar.
                </p>
              </div>
              <Switch
                id="product-published"
                name="published"
                aria-describedby="product-published-hint"
                checked={published}
                onCheckedChange={setPublished}
              />
            </div>
          </FormCard.Root>
        </div>
      </div>
    </>
  );
}

/** Cadastro (`/admin/products/new`) e edição (`/admin/products/:id`) de produto. */
export function AdminProductFormPage() {
  const { id = NEW_PRODUCT_ID } = useParams();
  const productsLink = useRouterLink(PRODUCTS_PATH);

  if (id === NEW_PRODUCT_ID) return <ProductForm key={id} />;

  const item = stockItems.find((stock) => stock.product.id === id);
  if (!item) {
    return (
      <div className="flex flex-col items-start gap-3">
        <h1 className="font-display text-h2 text-fg">Produto não encontrado</h1>
        <p className="font-ui text-caption text-muted">
          Nenhum produto com o id “{id}”.{" "}
          <a
            href={productsLink.href}
            onClick={productsLink.onClick}
            className="text-accent-soft underline-offset-2 hover:underline"
          >
            Voltar para Produtos
          </a>
        </p>
      </div>
    );
  }

  return <ProductForm key={id} item={item} />;
}
