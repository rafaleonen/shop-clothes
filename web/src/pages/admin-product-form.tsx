import { Check } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { useNavigate, useParams } from "react-router";
import { useRouterLink } from "../components/layout/use-router-link";
import { useCategories, type Category } from "../requests/categories";
import { useProduct, type CatalogProduct } from "../requests/products";
import { useStock } from "../requests/stock";
import { isApiError } from "../shared/api";
import { resolveProductImage } from "../shared/data/catalog";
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
import {
  apiErrorField,
  centsToInput,
  NEW_PRODUCT_ID,
  PRODUCTS_PATH,
  StockEntryError,
  useSaveProduct,
  validateProductForm,
  type ProductFormErrors,
  type ProductFormField,
  type ProductFormValues,
} from "./admin-product-form.logic";

/** Imagem escolhida no dropzone (object URL) ou a atual do produto. */
function useImagePreview(initialUrl: string | undefined) {
  const [file, setFile] = useState<File | null>(null);
  const [fileUrl, setFileUrl] = useState<string | null>(null);
  const [removed, setRemoved] = useState(false);

  // Libera o object URL anterior ao trocar de arquivo e ao desmontar.
  useEffect(() => {
    if (!fileUrl) return;
    return () => URL.revokeObjectURL(fileUrl);
  }, [fileUrl]);

  return {
    file,
    removed,
    preview: fileUrl ?? (removed ? undefined : initialUrl),
    select: (next: File) => {
      setFile(next);
      setFileUrl(URL.createObjectURL(next));
      setRemoved(false);
    },
    remove: () => {
      setFile(null);
      setFileUrl(null);
      setRemoved(true);
    },
  };
}

/** Categorias do select: subcategorias com o caminho ("Calçados › Tênis"). */
function categoryOptions(categories: Category[]) {
  const byId = new Map(categories.map((category) => [category.id, category]));
  const label = (category: Category): string => {
    const parent = category.parentId ? byId.get(category.parentId) : undefined;
    return parent ? `${label(parent)} › ${category.name}` : category.name;
  };
  return categories
    .map((category) => ({ value: category.id, label: label(category) }))
    .sort((a, b) => a.label.localeCompare(b.label, "pt-BR"));
}

function initialValues(product?: CatalogProduct): ProductFormValues {
  return {
    name: product?.name ?? "",
    description: product?.description ?? "",
    categoryId: product?.categoryId ?? "",
    sku: product?.sku ?? "",
    price: product ? centsToInput(product.priceCents) : "",
    initialStock: "",
    active: product?.active ?? true,
  };
}

function ProductForm({ product }: { product?: CatalogProduct }) {
  const navigate = useNavigate();
  const productsLink = useRouterLink(PRODUCTS_PATH);
  const isNew = !product;
  const categories = useCategories();
  const stock = useStock(product?.id ?? "");
  const stockLink = useRouterLink(`/admin/stock/${product?.id ?? ""}`);
  const image = useImagePreview(product ? resolveProductImage(product) : undefined);
  const save = useSaveProduct(product?.id ?? null);

  const [values, setValues] = useState(() => initialValues(product));
  const [errors, setErrors] = useState<ProductFormErrors>({});

  function update<K extends keyof ProductFormValues>(key: K, value: ProductFormValues[K]) {
    setValues((current) => ({ ...current, [key]: value }));
    if (key !== "active") {
      setErrors((current) => ({ ...current, [key]: undefined }));
    }
  }

  // Erro da API: no campo, quando ela diz qual; senão, no aviso geral.
  const apiField = save.error ? apiErrorField(save.error) : null;
  const fieldError = (field: ProductFormField) =>
    errors[field] ?? (apiField === field ? save.error?.message : undefined);
  const generalError =
    save.error instanceof StockEntryError
      ? `Produto criado, mas a entrada do estoque inicial falhou: ${save.error.message}. Salve de novo para tentar só a entrada.`
      : save.error && !apiField
        ? `Não foi possível salvar o produto: ${save.error.message}`
        : null;

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    const { errors: found, priceCents } = validateProductForm(values, isNew);
    setErrors(found);
    if (Object.values(found).some(Boolean)) return;
    save.mutate(
      {
        values,
        priceCents,
        imageFile: image.file,
        // Só manda remover se o produto tinha uma imagem gravada (não a do SKU).
        imageRemoved: image.removed && Boolean(product?.imageUrl),
      },
      { onSuccess: () => navigate(PRODUCTS_PATH) },
    );
  }

  const hint = (field: ProductFormField, fallback?: string) => {
    const message = fieldError(field) ?? fallback;
    return message ? <Field.Hint>{message}</Field.Hint> : null;
  };

  return (
    <form noValidate onSubmit={handleSubmit} className="contents">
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
          <h1 className="font-display text-h2 text-fg">
            {isNew ? "Cadastrar produto" : "Editar produto"}
          </h1>
        </div>
        <div className="flex items-center gap-3">
          <Button
            type="button"
            size="sm"
            variant="secondary"
            onClick={() => navigate(PRODUCTS_PATH)}
          >
            Cancelar
          </Button>
          <Button type="submit" size="sm" disabled={save.isPending}>
            <ButtonIcon size="sm">
              <Check />
            </ButtonIcon>
            {save.isPending ? "Salvando…" : "Salvar produto"}
          </Button>
        </div>
      </header>

      {generalError && (
        <p
          role="alert"
          className="rounded-lg border border-danger/25 bg-danger/8 px-4.5 py-3 font-ui text-[13px] text-falhou"
        >
          {generalError}
        </p>
      )}

      <div className="flex flex-col gap-6 lg:flex-row lg:items-start">
        <div className="flex min-w-0 flex-1 flex-col gap-6">
          <FormCard.Root>
            <FormCard.Header>
              <FormCard.Title>Informações básicas</FormCard.Title>
              <FormCard.Description>
                Como o produto aparece no catálogo.
              </FormCard.Description>
            </FormCard.Header>

            <Field.Root required invalid={Boolean(fieldError("name"))}>
              <Field.Label>Nome do produto</Field.Label>
              <Input.Root>
                <Input.Control
                  name="name"
                  placeholder="Ex.: Tênis Volt Runner"
                  value={values.name}
                  onChange={(event) => update("name", event.target.value)}
                />
              </Input.Root>
              {hint("name")}
            </Field.Root>

            <Field.Root invalid={Boolean(fieldError("description"))}>
              <Field.Label>Descrição</Field.Label>
              <Textarea
                name="description"
                maxLength={500}
                placeholder="Materiais, caimento e detalhes que ajudam na compra."
                value={values.description}
                onChange={(event) => update("description", event.target.value)}
              />
              {hint("description", "Até 500 caracteres.")}
            </Field.Root>

            <div className="grid gap-4 sm:grid-cols-2">
              <Field.Root required invalid={Boolean(fieldError("categoryId"))}>
                <Field.Label>Categoria</Field.Label>
                <Select.Root
                  name="categoryId"
                  value={values.categoryId}
                  onValueChange={(value) => update("categoryId", value)}
                  disabled={categories.isPending}
                >
                  <Select.Trigger variant="field">
                    <Select.Value
                      placeholder={
                        categories.isPending
                          ? "Carregando categorias…"
                          : "Selecione uma categoria"
                      }
                    />
                  </Select.Trigger>
                  <Select.Content>
                    {categoryOptions(categories.data ?? []).map(({ value, label }) => (
                      <Select.Item key={value} value={value}>
                        {label}
                      </Select.Item>
                    ))}
                  </Select.Content>
                </Select.Root>
                {hint("categoryId")}
              </Field.Root>

              <Field.Root required={isNew} invalid={Boolean(fieldError("sku"))}>
                <Field.Label>SKU</Field.Label>
                <Input.Root>
                  <Input.Control
                    name="sku"
                    placeholder="Ex.: SL-TEN-VOL-BR"
                    autoCapitalize="characters"
                    spellCheck={false}
                    // A API não altera o SKU depois do cadastro.
                    readOnly={!isNew}
                    value={values.sku}
                    onChange={(event) => update("sku", event.target.value)}
                    className="font-mono uppercase placeholder:font-sans placeholder:normal-case"
                  />
                </Input.Root>
                {hint(
                  "sku",
                  isNew
                    ? "Letras, números e hífen. Não muda depois."
                    : "Não pode ser alterado.",
                )}
              </Field.Root>
            </div>
          </FormCard.Root>

          <FormCard.Root>
            <FormCard.Header>
              <FormCard.Title>Preço e estoque</FormCard.Title>
            </FormCard.Header>

            <div className="grid gap-4 sm:grid-cols-2">
              <Field.Root required invalid={Boolean(fieldError("price"))}>
                <Field.Label>Preço</Field.Label>
                <Input.Root>
                  <Input.Prefix>R$</Input.Prefix>
                  <Input.Control
                    name="price"
                    inputMode="decimal"
                    placeholder="0,00"
                    value={values.price}
                    onChange={(event) => update("price", event.target.value)}
                  />
                </Input.Root>
                {hint("price")}
              </Field.Root>

              {isNew ? (
                <Field.Root invalid={Boolean(fieldError("initialStock"))}>
                  <Field.Label>Estoque inicial</Field.Label>
                  <Input.Root>
                    <Input.Control
                      name="initialStock"
                      type="number"
                      min={0}
                      inputMode="numeric"
                      placeholder="0"
                      value={values.initialStock}
                      onChange={(event) => update("initialStock", event.target.value)}
                    />
                  </Input.Root>
                  {hint("initialStock", "Entrada feita logo após o cadastro.")}
                </Field.Root>
              ) : (
                <div className="flex flex-col gap-2">
                  <span className="font-ui text-xs font-semibold text-text-secondary">
                    Estoque
                  </span>
                  <p className="flex h-11 items-center font-display text-[15px] font-bold text-fg">
                    {stock.isPending
                      ? "…"
                      : stock.isError
                        ? "Indisponível"
                        : `${stock.data.onHand} un. em estoque`}
                  </p>
                  <a
                    href={stockLink.href}
                    onClick={stockLink.onClick}
                    className="font-ui text-xs text-accent-soft underline-offset-2 hover:underline"
                  >
                    Ajustar na página de estoque
                  </a>
                </div>
              )}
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
                onFiles={([file]) => file && image.select(file)}
                className="h-55"
              >
                <Dropzone.Icon />
                <Dropzone.Title>Arraste a imagem aqui</Dropzone.Title>
                <Dropzone.Description>ou clique para selecionar</Dropzone.Description>
              </Dropzone.Root>
            )}
            {fieldError("image") && (
              <p role="alert" className="font-ui text-xs text-falhou">
                {fieldError("image")}
              </p>
            )}
          </FormCard.Root>

          {!isNew && (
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
                    Desligado, sai do catálogo ao salvar.
                  </p>
                </div>
                <Switch
                  id="product-published"
                  name="active"
                  aria-describedby="product-published-hint"
                  checked={values.active}
                  onCheckedChange={(checked) => update("active", checked)}
                />
              </div>
            </FormCard.Root>
          )}
        </div>
      </div>
    </form>
  );
}

function ProductNotFound({ id }: { id: string }) {
  const productsLink = useRouterLink(PRODUCTS_PATH);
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

function EditProduct({ id }: { id: string }) {
  const product = useProduct(id);

  if (product.isPending) {
    return (
      <div aria-busy aria-label="Carregando produto" className="flex flex-col gap-6">
        <div className="h-16 w-1/3 animate-pulse rounded bg-surface" />
        <div className="h-80 animate-pulse rounded-lg bg-surface" />
      </div>
    );
  }

  if (product.isError) {
    const status = isApiError(product.error) ? product.error.status : 0;
    // Id malformado (400) ou inexistente (404).
    if (status === 400 || status === 404) return <ProductNotFound id={id} />;
    return (
      <div className="flex flex-col items-start gap-4">
        <h1 className="font-display text-h2 text-fg">
          Não foi possível carregar o produto
        </h1>
        <Button variant="secondary" size="sm" onClick={() => product.refetch()}>
          Tentar de novo
        </Button>
      </div>
    );
  }

  return <ProductForm product={product.data} />;
}

/** Cadastro (`/admin/products/new`) e edição (`/admin/products/:id`) de produto. */
export function AdminProductFormPage() {
  const { id = NEW_PRODUCT_ID } = useParams();
  // `key`: trocar de produto (ou ir para "novo") recomeça o formulário do zero.
  return id === NEW_PRODUCT_ID ? (
    <ProductForm key={id} />
  ) : (
    <EditProduct key={id} id={id} />
  );
}
