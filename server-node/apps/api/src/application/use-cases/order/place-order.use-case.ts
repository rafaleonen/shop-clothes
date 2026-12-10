import { left, right, type Either } from "@/core/either";
import type { Clock } from "@/application/ports/clock";
import type { IdGenerator } from "@/application/ports/id-generator";
import type { UnitOfWork } from "@/application/ports/unit-of-work";
import { Order } from "@/domain/entities/order.entity";
import { EmptyCartError } from "@/domain/errors/cart.errors";
import type { InvalidValueError } from "@/domain/errors/shared.errors";
import {
  StockVersionConflictError,
  type InsufficientStockError,
} from "@/domain/errors/stock.errors";
import type { CartRepository } from "@/domain/repositories/cart.repository";
import type { ProductRepository } from "@/domain/repositories/product.repository";
import type {
  OrderPricingService,
  PriceCartError,
} from "@/domain/services/order-pricing.service";
import type { StockAllocationService } from "@/domain/services/stock-allocation.service";
import { CardLast4 } from "@/domain/value-objects/card-last4.vo";
import type { OrderLines } from "@/domain/value-objects/order-lines.vo";

export interface PlaceOrderInput {
  /** Dono do carrinho: o `sub` do token da loja. */
  userId: string;
  /** Só os 4 últimos dígitos do cartão (o web nunca envia o número inteiro). */
  cardLast4: string;
}

export type PlaceOrderError =
  | InvalidValueError
  | PriceCartError
  | InsufficientStockError
  | StockVersionConflictError;

/**
 * Tentativas seguidas quando outro checkout altera o mesmo saldo entre a leitura e a escrita
 * (lock otimista). Cada tentativa recarrega o estoque numa transação nova.
 */
export const MAX_PLACE_ORDER_ATTEMPTS = 3;

/**
 * Checkout: o carrinho do usuário vira um pedido `PENDING`, com o preço copiado de cada produto.
 *
 * Numa transação só (exceção consciente a "uma transação, um agregado"): grava o pedido,
 * reserva o estoque de todos os itens (tudo ou nada) e grava `order.created` no outbox, que o
 * relay publica para os workers cobrarem. Sem estoque para um item, nada é gravado.
 *
 * O carrinho (Redis) só é apagado depois do commit. Se o DEL falhar, o pedido já existe e o
 * carrinho continua cheio: o usuário vê o pedido e pode esvaziar o carrinho à mão.
 */
export class PlaceOrder {
  constructor(
    private readonly carts: CartRepository,
    private readonly products: ProductRepository,
    private readonly unitOfWork: UnitOfWork,
    private readonly pricing: OrderPricingService,
    private readonly allocation: StockAllocationService,
    private readonly idGenerator: IdGenerator,
    private readonly clock: Clock,
  ) {}

  async execute(input: PlaceOrderInput): Promise<Either<PlaceOrderError, Order>> {
    const card = CardLast4.of(input.cardLast4);
    if (card.isLeft()) return left(card.value);

    const cart = await this.carts.findByUserId(input.userId);
    if (!cart) return left(new EmptyCartError());

    // O preço é o do momento da leitura: fica copiado no pedido (snapshot).
    const products = await this.products.findByIds(
      cart.lines.map((line) => line.productId),
    );
    const lines = this.pricing.price(cart, products, () =>
      this.idGenerator.generate(),
    );
    if (lines.isLeft()) return left(lines.value);

    const orderId = this.idGenerator.generate();
    const now = this.clock.now();

    for (let attempt = 1; ; attempt++) {
      const placed = await this.placeOnce(orderId, input.userId, card.value, lines.value, now);
      if (
        placed.isLeft() &&
        placed.value instanceof StockVersionConflictError &&
        attempt < MAX_PLACE_ORDER_ATTEMPTS
      ) {
        continue;
      }
      if (placed.isLeft()) return placed;

      await this.carts.delete(input.userId);
      return placed;
    }
  }

  /** Uma tentativa, numa transação: qualquer `left` desfaz o pedido, as reservas e o outbox. */
  private placeOnce(
    orderId: string,
    userId: string,
    cardLast4: CardLast4,
    lines: OrderLines,
    now: Date,
  ) {
    return this.unitOfWork.run(
      async ({
        orders,
        stock,
        outbox,
      }): Promise<
        Either<InsufficientStockError | StockVersionConflictError, Order>
      > => {
        // Um Order novo a cada tentativa: o da anterior já reservou (em memória) e perdeu os eventos.
        const order = Order.place(orderId, { userId, cardLast4, lines, now });

        const stockItems = await stock.findByProducts(
          order.items.map((item) => item.productId),
        );
        const reserved = this.allocation.reserve(order, stockItems, now);
        if (reserved.isLeft()) return left(reserved.value);

        // O pedido antes do estoque: os movimentos de reserva referenciam o pedido (FK).
        await orders.create(order);
        for (const stockItem of stockItems) {
          const updated = await stock.update(stockItem);
          if (updated.isLeft()) {
            const error = updated.value;
            if (error instanceof StockVersionConflictError) return left(error);
            // Movimento já gravado para um pedido que acabou de nascer: só com bug (id repetido).
            throw new RangeError(
              `Reserva já registrada para o pedido novo ${orderId}: ${error.message}`,
            );
          }
        }

        await outbox.add("order", order.pullEvents());
        return right(order);
      },
    );
  }
}
