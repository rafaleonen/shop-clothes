import type { FastifyReply } from "fastify";
import type { AddCartItem } from "@/application/use-cases/cart/add-cart-item.use-case";
import type { ChangeCartItemQuantity } from "@/application/use-cases/cart/change-cart-item-quantity.use-case";
import type { ClearCart } from "@/application/use-cases/cart/clear-cart.use-case";
import type { LoadCart } from "@/application/use-cases/cart/load-cart.use-case";
import type { RemoveCartItem } from "@/application/use-cases/cart/remove-cart-item.use-case";
import { handleDomainError } from "@/presentation/errors/error-handler";
import { CartPresenter } from "@/presentation/presenters/cart.presenter";
import type {
  AddCartItemBody,
  CartItemParams,
  ChangeCartItemBody,
} from "@/presentation/schemas/cart.schemas";

export interface CartUseCases {
  load: LoadCart;
  add: AddCartItem;
  changeQuantity: ChangeCartItemQuantity;
  remove: RemoveCartItem;
  clear: ClearCart;
}

/**
 * O carrinho do usuário logado: o `userId` vem sempre do token (`sub`), nunca da URL ou do body.
 * Toda alteração devolve o carrinho inteiro, para o web não precisar de um GET em seguida.
 */
export class CartController {
  constructor(private readonly useCases: CartUseCases) {}

  async load(userId: string) {
    return CartPresenter.toHttp(await this.useCases.load.execute({ userId }));
  }

  async add(userId: string, { productId, quantity }: AddCartItemBody, reply: FastifyReply) {
    const result = await this.useCases.add.execute({ userId, productId, quantity });
    if (result.isLeft()) return handleDomainError(result.value, reply);

    return CartPresenter.toHttp(result.value);
  }

  async changeQuantity(
    userId: string,
    { productId }: CartItemParams,
    { quantity }: ChangeCartItemBody,
    reply: FastifyReply,
  ) {
    const result = await this.useCases.changeQuantity.execute({ userId, productId, quantity });
    if (result.isLeft()) return handleDomainError(result.value, reply);

    return CartPresenter.toHttp(result.value);
  }

  async remove(userId: string, { productId }: CartItemParams) {
    return CartPresenter.toHttp(await this.useCases.remove.execute({ userId, productId }));
  }

  async clear(userId: string, reply: FastifyReply) {
    await this.useCases.clear.execute({ userId });
    return reply.status(204).send();
  }
}
