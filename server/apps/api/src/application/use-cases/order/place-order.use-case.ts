import { left, right, type Either } from "@/core/either";
import { IdempotencyKeyReusedError } from "@/application/errors/idempotency.errors";
import type { Clock } from "@/application/ports/clock";
import type {
  IdempotencyKeyRef,
  IdempotencyRepository,
} from "@/application/ports/idempotency";
import type { IdGenerator } from "@/application/ports/id-generator";
import { noOrderMetrics, type OrderMetrics } from "@/application/ports/order-metrics";
import type { UnitOfWork } from "@/application/ports/unit-of-work";
import { Order } from "@/domain/entities/order.entity";
import { EmptyCartError } from "@/domain/errors/cart.errors";
import type { InvalidValueError } from "@/domain/errors/shared.errors";
import {
  StockVersionConflictError,
  type InsufficientStockError,
} from "@/domain/errors/stock.errors";
import type { CartRepository } from "@/domain/repositories/cart.repository";
import type { OrderRepository } from "@/domain/repositories/order.repository";
import type { ProductRepository } from "@/domain/repositories/product.repository";
import type {
  OrderPricingService,
  PriceCartError,
} from "@/domain/services/order-pricing.service";
import type { StockAllocationService } from "@/domain/services/stock-allocation.service";
import { CardLast4 } from "@/domain/value-objects/card-last4.vo";
import type { OrderLines } from "@/domain/value-objects/order-lines.vo";

/** A operação na tabela idempotency_keys: a mesma chave vale uma vez por usuário e por operação. */
export const PLACE_ORDER_SCOPE = "place_order";

export interface PlaceOrderInput {
  /** Dono do carrinho: o `sub` do token da loja. */
  userId: string;
  /** Só os 4 últimos dígitos do cartão (o web nunca envia o número inteiro). */
  cardLast4: string;
  /**
   * Header `Idempotency-Key`. Com ela, repetir o checkout (duplo clique, retry depois de um
   * timeout) devolve o pedido já criado em vez de criar outro. Sem ela, cada chamada é um pedido.
   */
  idempotencyKey?: string;
}

export interface PlacedOrder {
  order: Order;
  /** true: a chave já tinha sido usada e este é o pedido da primeira requisição. */
  replayed: boolean;
}

export type PlaceOrderError =
  | InvalidValueError
  | IdempotencyKeyReusedError
  | PriceCartError
  | InsufficientStockError
  | StockVersionConflictError;

export interface PlaceOrderDependencies {
  carts: CartRepository;
  products: ProductRepository;
  /** Fora da transação: para devolver o pedido de uma repetição. */
  orders: OrderRepository;
  /** Fora da transação: para reconhecer uma repetição antes de ler o carrinho. */
  idempotencyKeys: IdempotencyRepository;
  unitOfWork: UnitOfWork;
  pricing: OrderPricingService;
  allocation: StockAllocationService;
  idGenerator: IdGenerator;
  clock: Clock;
  /** Métricas de negócio: o pedido novo conta como `PENDING` (a repetição pela chave, não). */
  metrics?: OrderMetrics;
}

type Placement = { kind: "placed"; order: Order } | { kind: "replay" };

/**
 * Checkout: o carrinho do usuário vira um pedido `PENDING`, com o preço copiado de cada produto.
 *
 * Numa transação só (exceção consciente a "uma transação, um agregado"): registra a
 * Idempotency-Key, trava os saldos dos produtos (lock pessimista, em ordem de product_id),
 * grava o pedido, reserva o estoque de todos os itens (tudo ou nada) e grava `order.created` no
 * outbox. Sem estoque para um item, nada é gravado. Dois checkouts do último item fazem fila no
 * saldo: o segundo enxerga a reserva do primeiro e recebe InsufficientStockError, sem retry.
 *
 * O carrinho (Redis) só é apagado depois do commit. Se o DEL falhar, o pedido já existe e o
 * carrinho continua cheio: o usuário vê o pedido e pode esvaziar o carrinho à mão.
 */
export class PlaceOrder {
  constructor(private readonly deps: PlaceOrderDependencies) {}

  async execute(input: PlaceOrderInput): Promise<Either<PlaceOrderError, PlacedOrder>> {
    const card = CardLast4.of(input.cardLast4);
    if (card.isLeft()) return left(card.value);

    const idempotency =
      input.idempotencyKey === undefined
        ? undefined
        : {
            ref: { userId: input.userId, scope: PLACE_ORDER_SCOPE, key: input.idempotencyKey },
            fingerprint: `cardLast4=${card.value.value}`,
          };

    // Repetição de um checkout que já terminou: o carrinho já foi apagado, então a resposta tem
    // de vir da chave, antes de olhar o carrinho.
    const earlyReplay = idempotency && (await this.replay(idempotency.ref, idempotency.fingerprint));
    if (earlyReplay) return earlyReplay;

    const cart = await this.deps.carts.findByUserId(input.userId);
    if (!cart) {
      // A primeira requisição pode ter terminado entre a checagem acima e esta leitura.
      const lateReplay =
        idempotency && (await this.replay(idempotency.ref, idempotency.fingerprint));
      return lateReplay ?? left(new EmptyCartError());
    }

    // O preço é o do momento da leitura: fica copiado no pedido (snapshot).
    const products = await this.deps.products.findByIds(
      cart.lines.map((line) => line.productId),
    );
    const lines = this.deps.pricing.price(cart, products, () => this.deps.idGenerator.generate());
    if (lines.isLeft()) return left(lines.value);

    const orderId = this.deps.idGenerator.generate();
    const placed = await this.place(orderId, input.userId, card.value, lines.value, idempotency);
    if (placed.isLeft()) return left(placed.value);

    if (placed.value.kind === "placed") {
      const order = placed.value.order;
      (this.deps.metrics ?? noOrderMetrics).statusChanged({
        status: order.status,
        placedAt: order.placedAt,
        occurredAt: order.placedAt,
      });
      await this.deps.carts.delete(input.userId);
      return right({ order: placed.value.order, replayed: false });
    }

    // Uma requisição concorrente com a mesma chave terminou primeiro: a resposta é o pedido dela.
    // (Só acontece com chave: sem ela a transação nunca devolve "replay".)
    const replayed = idempotency && (await this.replay(idempotency.ref, idempotency.fingerprint));
    if (replayed) return replayed;
    throw new RangeError("Idempotency-Key em conflito sem registro");
  }

  /** Numa transação: qualquer `left` desfaz a chave, o pedido, as reservas e o outbox. */
  private place(
    orderId: string,
    userId: string,
    cardLast4: CardLast4,
    lines: OrderLines,
    idempotency: { ref: IdempotencyKeyRef; fingerprint: string } | undefined,
  ) {
    return this.deps.unitOfWork.run(
      async ({
        orders,
        stock,
        outbox,
        idempotencyKeys,
      }): Promise<Either<InsufficientStockError | StockVersionConflictError, Placement>> => {
        const now = this.deps.clock.now();

        // Primeiro a chave: uma requisição concorrente com a mesma chave espera aqui (no índice),
        // antes de travar o estoque, e depois sai como repetição.
        if (idempotency) {
          const isNew = await idempotencyKeys.register({
            ...idempotency.ref,
            fingerprint: idempotency.fingerprint,
            resourceId: orderId,
            createdAt: now,
          });
          if (!isNew) return right({ kind: "replay" });
        }

        const order = Order.place(orderId, { userId, cardLast4, lines, now });

        // Lock pessimista: os saldos ficam travados até o commit; outro checkout dos mesmos
        // produtos espera aqui e depois enxerga estas reservas.
        const stockItems = await stock.findByProductsForUpdate(
          order.items.map((item) => item.productId),
        );
        const reserved = this.deps.allocation.reserve(order, stockItems, now);
        if (reserved.isLeft()) return left(reserved.value);

        // O pedido antes do estoque: os movimentos de reserva referenciam o pedido (FK).
        await orders.create(order);
        for (const stockItem of stockItems) {
          const updated = await stock.update(stockItem);
          if (updated.isLeft()) {
            const error = updated.value;
            // Com o lock, a version não diverge: conflito = alguém escreveu sem travar (bug).
            if (error instanceof StockVersionConflictError) return left(error);
            // Movimento já gravado para um pedido que acabou de nascer: só com bug (id repetido).
            throw new RangeError(
              `Reserva já registrada para o pedido novo ${orderId}: ${error.message}`,
            );
          }
        }

        await outbox.add("order", order.pullEvents());
        return right({ kind: "placed", order });
      },
    );
  }

  /** O pedido de uma chave já usada; null se a chave ainda não existe. */
  private async replay(
    ref: IdempotencyKeyRef,
    fingerprint: string,
  ): Promise<Either<IdempotencyKeyReusedError, PlacedOrder> | null> {
    const record = await this.deps.idempotencyKeys.find(ref);
    if (!record) return null;
    if (record.fingerprint !== fingerprint) return left(new IdempotencyKeyReusedError(ref.key));

    const order = await this.deps.orders.findById(record.resourceId);
    // Chave e pedido são gravados na mesma transação: um sem o outro é bug.
    if (!order) throw new RangeError(`Idempotency-Key sem pedido: ${record.resourceId}`);
    return right({ order, replayed: true });
  }
}
