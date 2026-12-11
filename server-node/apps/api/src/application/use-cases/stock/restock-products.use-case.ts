import { left, right, type Either } from "@/core/either";
import type { Clock } from "@/application/ports/clock";
import type { UnitOfWork } from "@/application/ports/unit-of-work";
import type { StockItem } from "@/domain/entities/stock-item.entity";
import { InvalidValueError } from "@/domain/errors/shared.errors";
import {
  StockItemNotFoundError,
  StockVersionConflictError,
} from "@/domain/errors/stock.errors";
import { Quantity } from "@/domain/value-objects/quantity.vo";
import type {
  RestockProductError,
  RestockProductInput,
} from "./restock-product.use-case";

export interface RestockProductsInput {
  /** Uma entrada por produto (sem repetir), na ordem em que o resultado volta. */
  items: readonly RestockProductInput[];
}

export type RestockProductsError = RestockProductError;

/**
 * Entrada de mercadoria em lote (ex.: uma nota de compra): o `RestockProduct` para vários
 * produtos, **tudo ou nada**, numa transação só. Trava todos os saldos de uma vez, em ordem de
 * product_id (`findByProductsForUpdate`, a mesma ordem do checkout e da saga: sem deadlock).
 * Qualquer item inválido ou sem estoque desfaz o lote inteiro. Devolve os saldos na ordem pedida.
 */
export class RestockProducts {
  constructor(
    private readonly unitOfWork: UnitOfWork,
    private readonly clock: Clock,
  ) {}

  async execute(
    input: RestockProductsInput,
  ): Promise<Either<RestockProductsError, StockItem[]>> {
    const productIds = input.items.map((item) => item.productId);
    if (productIds.length === 0) {
      return left(new InvalidValueError("items", "informe ao menos um produto"));
    }
    // Repetido viraria duas alterações na mesma instância: some uma linha só.
    if (new Set(productIds).size !== productIds.length) {
      return left(new InvalidValueError("items", "produto repetido no lote"));
    }

    const entries: { productId: string; quantity: Quantity }[] = [];
    for (const { productId, quantity } of input.items) {
      const parsed = Quantity.of(quantity);
      if (parsed.isLeft()) return left(parsed.value);
      entries.push({ productId, quantity: parsed.value });
    }

    return this.unitOfWork.run(async ({ stock }) => {
      const locked = await stock.findByProductsForUpdate(productIds);
      const byProduct = new Map(locked.map((item) => [item.productId, item]));

      // Confere tudo antes de alterar qualquer saldo.
      const changes: { item: StockItem; quantity: Quantity }[] = [];
      for (const { productId, quantity } of entries) {
        const item = byProduct.get(productId);
        if (!item) return left(new StockItemNotFoundError(productId));
        changes.push({ item, quantity });
      }

      const now = this.clock.now();
      for (const { item, quantity } of changes) item.restock(quantity, now);
      const items = changes.map(({ item }) => item);

      for (const item of items) {
        const updated = await stock.update(item);
        if (updated.isLeft()) {
          const error = updated.value;
          // Com o lock, a version não diverge: conflito = escrita sem travar (bug), volta como 409.
          if (error instanceof StockVersionConflictError) return left(error);
          // ADJUST não tem pedido e nunca conflita na unique (pedido, produto, tipo).
          throw new RangeError(`Ajuste de estoque registrado em dobro: ${error.message}`);
        }
      }
      return right(items);
    });
  }
}
