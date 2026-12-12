import { z } from "zod";

export const cartSchema = z.object({
  /** Sem preço: ele é copiado do produto só no checkout. */
  items: z.array(z.object({ productId: z.uuid(), quantity: z.number().int() })),
  /** Soma das quantidades (o número no ícone do carrinho). */
  totalQuantity: z.number().int(),
});

export const cartItemParamsSchema = z.object({ productId: z.uuid() });

/** O formato da quantidade (inteiro entre 1 e Quantity.MAX) é do VO: 422 com `field`. */
export const addCartItemBodySchema = z.object({
  productId: z.uuid(),
  quantity: z.number().describe("Somada ao que já está no carrinho."),
});

export const changeCartItemBodySchema = z.object({
  quantity: z.number().describe("A nova quantidade (substitui a atual)."),
});

export type CartResponse = z.infer<typeof cartSchema>;
export type CartItemParams = z.infer<typeof cartItemParamsSchema>;
export type AddCartItemBody = z.infer<typeof addCartItemBodySchema>;
export type ChangeCartItemBody = z.infer<typeof changeCartItemBodySchema>;
