import { AggregateRoot } from "@/core/aggregate-root";
import { left, right, type Either } from "@/core/either";
import type { Quantity } from "@/domain/value-objects/quantity.vo";
import { StockLevel } from "@/domain/value-objects/stock-level.vo";
import {
  InsufficientStockError,
  InvalidStockOperationError,
} from "@/domain/errors/stock.errors";
import {
  StockMovementEnum,
  type StockMovementType,
} from "@/domain/enums/stock.enums";

// Registro imutável de algo que aconteceu. Sem id: o banco gera ao inserir.
export interface StockMovement {
  readonly productId: string;
  readonly type: StockMovementType;
  readonly quantity: number; // positivo; só ADJUST pode ser negativo
  readonly orderId: string | null;
  readonly occurredAt: Date;
}

// Invariante: reserved <= onHand. Garantida por todos os métodos abaixo.
export interface StockItemProps {
  productId: string;
  onHand: StockLevel; // físico no armazém
  reserved: StockLevel; // separado para pedidos ainda não confirmados
  version: number;
}

export interface CreateStockItemProps {
  productId: string;
  initialOnHand: StockLevel;
}

export class StockItem extends AggregateRoot<StockItemProps> {
  private movements: StockMovement[] = [];

  private constructor(id: string, props: StockItemProps) {
    super(id, props);
  }

  // Não falha: initialOnHand já é um StockLevel válido e reserved começa em zero.
  static create(id: string, props: CreateStockItemProps): StockItem {
    return new StockItem(id, {
      productId: props.productId,
      onHand: props.initialOnHand,
      reserved: StockLevel.zero(),
      version: 0,
    });
  }

  static restore(id: string, props: StockItemProps): StockItem {
    return new StockItem(id, props);
  }

  get productId(): string {
    return this.props.productId;
  }

  get onHand(): StockLevel {
    return this.props.onHand;
  }

  get reserved(): StockLevel {
    return this.props.reserved;
  }

  get version(): number {
    return this.props.version;
  }

  /** O que ainda pode ser vendido. Nunca negativo, pela invariante. */
  get available(): StockLevel {
    return this.props.onHand.minus(this.props.reserved);
  }

  /** Separa unidades para um pedido que ainda não foi pago. */
  reserve(
    orderId: string,
    qty: Quantity,
    now: Date,
  ): Either<InsufficientStockError, void> {
    const check = this.ensureAvailable(qty);
    if (check.isLeft()) return check;

    this.props.reserved = this.props.reserved.plus(qty);
    this.recordMovement(StockMovementEnum.Reserve, qty.value, orderId, now);
    return right(undefined);
  }

  /** Devolve ao disponível uma reserva de pedido cancelado ou com pagamento recusado. */
  release(
    orderId: string,
    qty: Quantity,
    now: Date,
  ): Either<InvalidStockOperationError, void> {
    const check = this.ensureReserved(qty, "liberar");
    if (check.isLeft()) return check;

    this.props.reserved = this.props.reserved.minus(qty);
    this.recordMovement(StockMovementEnum.Release, qty.value, orderId, now);
    return right(undefined);
  }

  /** Pedido pago: a reserva vira saída física do armazém. */
  commit(
    orderId: string,
    qty: Quantity,
    now: Date,
  ): Either<InvalidStockOperationError, void> {
    const check = this.ensureReserved(qty, "confirmar");
    if (check.isLeft()) return check;

    this.props.reserved = this.props.reserved.minus(qty);
    this.props.onHand = this.props.onHand.minus(qty);
    this.recordMovement(StockMovementEnum.Commit, qty.value, orderId, now);
    return right(undefined);
  }

  /** Entrada de mercadoria (compra, devolução). */
  restock(qty: Quantity, now: Date): void {
    this.props.onHand = this.props.onHand.plus(qty);
    this.recordMovement(StockMovementEnum.Adjust, qty.value, null, now);
  }

  /** Baixa manual (perda, avaria, inventário). Não pode tocar no que já está reservado. */
  writeOff(qty: Quantity, now: Date): Either<InsufficientStockError, void> {
    const check = this.ensureAvailable(qty);
    if (check.isLeft()) return check;

    this.props.onHand = this.props.onHand.minus(qty);
    this.recordMovement(StockMovementEnum.Adjust, -qty.value, null, now);
    return right(undefined);
  }

  // O repositório chama depois de salvar o saldo, para gravar os movimentos na mesma transação.
  pullMovements(): StockMovement[] {
    const pending = this.movements;
    this.movements = [];
    return pending;
  }

  private ensureAvailable(qty: Quantity): Either<InsufficientStockError, void> {
    const available = this.available;
    if (!available.covers(qty)) {
      return left(
        new InsufficientStockError(this.id, qty.value, available.value),
      );
    }
    return right(undefined);
  }

  private ensureReserved(
    qty: Quantity,
    action: string,
  ): Either<InvalidStockOperationError, void> {
    if (!this.props.reserved.covers(qty)) {
      return left(
        new InvalidStockOperationError(
          `Não é possível ${action} ${qty.value}: há apenas ${this.props.reserved.value} reservado(s)`,
        ),
      );
    }
    return right(undefined);
  }

  private recordMovement(
    type: StockMovementType,
    quantity: number,
    orderId: string | null,
    at: Date,
  ): void {
    this.movements.push({
      productId: this.id,
      type,
      quantity,
      orderId,
      occurredAt: at,
    });
  }
}
