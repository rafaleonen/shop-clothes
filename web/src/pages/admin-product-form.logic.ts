import { useMutation } from "@tanstack/react-query";
import { useRef } from "react";
import {
  useCreateProduct,
  useUpdateProduct,
  useUploadImage,
  useUploadProductImage,
  type Product,
} from "../requests/products";
import { useRestockStock } from "../requests/stock";
import { isApiError } from "../shared/api";

export const NEW_PRODUCT_ID = "new";
export const PRODUCTS_PATH = "/admin/products";

/** Valores do formulário como o usuário digitou (texto); a conversão é na validação. */
export type ProductFormValues = {
  name: string;
  description: string;
  categoryId: string;
  sku: string;
  /** "149,90" ou "1.299,90". */
  price: string;
  /** Só no cadastro: vira uma entrada de estoque depois de criar. */
  initialStock: string;
  /** Só na edição: `false` tira de venda. */
  active: boolean;
};

export type ProductFormField = Exclude<keyof ProductFormValues, "active"> | "image";
export type ProductFormErrors = Partial<Record<ProductFormField, string>>;

/** Centavos → texto do campo de preço: `14900` → `149,00`. */
export function centsToInput(cents: number) {
  return (cents / 100).toFixed(2).replace(".", ",");
}

/** Texto do campo de preço → centavos (`null` se não for um valor válido). */
export function parsePrice(text: string) {
  const normalized = text.trim().replace(/\./g, "").replace(",", ".");
  if (!/^\d+(\.\d{1,2})?$/.test(normalized)) return null;
  return Math.round(Number(normalized) * 100);
}

const SKU_PATTERN = /^[A-Za-z0-9-]{3,32}$/;

/** Mesmas regras da API, para avisar antes de enviar. `isNew` valida SKU e estoque inicial. */
export function validateProductForm(values: ProductFormValues, isNew: boolean) {
  const errors: ProductFormErrors = {};
  if (!values.name.trim()) errors.name = "Informe o nome do produto.";
  if (values.description.length > 500) errors.description = "Use até 500 caracteres.";
  if (!values.categoryId) errors.categoryId = "Selecione uma categoria.";
  const priceCents = parsePrice(values.price);
  if (priceCents === null) errors.price = "Informe um preço como 149,90.";
  if (isNew) {
    if (!SKU_PATTERN.test(values.sku.trim())) {
      errors.sku = "De 3 a 32 caracteres: letras, números e hífen.";
    }
    const stock = values.initialStock.trim();
    if (stock && !/^\d+$/.test(stock)) errors.initialStock = "Informe um número inteiro.";
  }
  return { errors, priceCents: priceCents ?? 0 };
}

/** Campo do erro da API (`field`) → campo do formulário. */
const apiFieldToForm: Record<string, ProductFormField> = {
  name: "name",
  description: "description",
  categoryId: "categoryId",
  sku: "sku",
  priceCents: "price",
  imageUrl: "image",
  file: "image",
  quantity: "initialStock",
};

/** Erro da API num campo do formulário, quando ela diz qual é; senão `null`. */
export function apiErrorField(error: unknown): ProductFormField | null {
  if (!isApiError(error)) return null;
  const field = error.field ?? error.issues?.[0]?.field;
  return (field && apiFieldToForm[field]) || null;
}

type SaveInput = {
  values: ProductFormValues;
  priceCents: number;
  /** Arquivo novo escolhido no dropzone. */
  imageFile: File | null;
  /** A imagem atual foi removida (sem arquivo novo). */
  imageRemoved: boolean;
};

/**
 * Salva o produto em etapas, todas pelos hooks de `requests` (cada um cuida do cache):
 * - cadastro: envia a imagem, cria o produto e, com estoque inicial, faz a entrada;
 * - edição: altera os dados e, com arquivo novo, envia a imagem do produto.
 *
 * Se o cadastro der certo e a entrada de estoque falhar, o produto criado fica guardado:
 * salvar de novo só repete a entrada, sem criar outro (o SKU já existiria).
 */
export function useSaveProduct(productId: string | null) {
  const createProduct = useCreateProduct();
  const updateProduct = useUpdateProduct();
  const uploadImage = useUploadImage();
  const uploadProductImage = useUploadProductImage();
  const restock = useRestockStock();
  const created = useRef<Product | null>(null);

  return useMutation({
    mutationFn: async ({ values, priceCents, imageFile, imageRemoved }: SaveInput) => {
      if (productId) {
        await updateProduct.mutateAsync({
          id: productId,
          input: {
            name: values.name.trim(),
            // Vazio apaga a descrição (a API grava o texto aparado).
            description: values.description.trim(),
            priceCents,
            categoryId: values.categoryId,
            active: values.active,
            ...(imageRemoved && !imageFile && { imageUrl: null }),
          },
        });
        if (imageFile) {
          await uploadProductImage.mutateAsync({ id: productId, file: imageFile });
        }
        return;
      }

      if (!created.current) {
        const imageUrl = imageFile
          ? (await uploadImage.mutateAsync(imageFile)).url
          : undefined;
        created.current = await createProduct.mutateAsync({
          name: values.name.trim(),
          description: values.description.trim() || undefined,
          priceCents,
          categoryId: values.categoryId,
          sku: values.sku.trim().toUpperCase(),
          imageUrl,
        });
      }
      const quantity = Number(values.initialStock.trim() || 0);
      if (quantity > 0) {
        try {
          await restock.mutateAsync({ productId: created.current.id, quantity });
        } catch (error) {
          throw new StockEntryError(error);
        }
      }
    },
  });
}

/** O produto foi criado, mas a entrada do estoque inicial falhou. */
export class StockEntryError extends Error {
  constructor(cause: unknown) {
    super(cause instanceof Error ? cause.message : "Falha na entrada de estoque", { cause });
    this.name = "StockEntryError";
  }
}
