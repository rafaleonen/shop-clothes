import {
  ArrowDownToLine,
  ArrowUpFromLine,
  Lock,
  LockOpen,
  ShoppingBag,
  type LucideIcon,
} from "lucide-react";
import { orderNumber } from "../components/order-details/order-status";
import { useRestockStock, useWriteOffStock, type StockMovement } from "../requests/stock";
import { isApiError } from "../shared/api";

export const STOCK_PATH = "/admin/stock";

/** Quantas movimentações recentes o painel lateral mostra. */
export const RECENT_MOVEMENTS = 5;

/** Entrada soma ao físico (`restock`); saída tira do disponível (`write-off`). */
export type AdjustmentType = "entrada" | "saida";

export const adjustmentTypes: Record<AdjustmentType, { label: string; icon: LucideIcon }> = {
  entrada: { label: "Entrada", icon: ArrowDownToLine },
  saida: { label: "Saída", icon: ArrowUpFromLine },
};

export const typeOrder: AdjustmentType[] = ["entrada", "saida"];

/** Motivos por tipo. Ainda só na tela: a API recebe apenas a quantidade. */
export const movementReasons: Record<AdjustmentType, string[]> = {
  entrada: ["Recebimento de fornecedor", "Devolução de cliente", "Transferência entre lojas"],
  saida: ["Avaria", "Perda ou extravio", "Uso interno"],
};

/** Limites e valor inicial da quantidade. Saída nunca passa do disponível. */
export function quantityRange(type: AdjustmentType, available: number) {
  if (type === "entrada") return { min: 1, max: 9999, initial: 10 };
  const initial = Math.min(1, available);
  return { min: initial, max: available, initial };
}

export function availableAfter(type: AdjustmentType, available: number, quantity: number) {
  return type === "entrada" ? available + quantity : available - quantity;
}

export type MinimumStatus = { tone: "ok" | "low"; label: string };

export function minimumStatus(before: number, after: number, minimum: number): MinimumStatus {
  const wasLow = before < minimum;
  if (after < minimum) {
    return { tone: "low", label: wasLow ? "Continua abaixo do mínimo" : "Fica abaixo do mínimo" };
  }
  return { tone: "ok", label: wasLow ? "Volta a ficar acima do mínimo" : "Continua acima do mínimo" };
}

type MovementView = {
  title: string;
  icon: LucideIcon;
  /** Quantidade com sinal, para exibir (`+5`, `−2`). */
  quantity: string;
  tone: "positive" | "negative";
};

const plus = (n: number) => `+${n}`;
const minus = (n: number) => `−${n}`;

/**
 * Como cada movimento do extrato aparece. Sinal pelo efeito no disponível; `COMMIT`
 * (venda confirmada) tira do físico. `ADJUST` vem com sinal: positivo é entrada.
 */
export function describeMovement({ type, quantity, orderId }: StockMovement): MovementView {
  const order = orderId ? ` · Pedido #${orderNumber(orderId)}` : "";
  switch (type) {
    case "RESERVE":
      return { title: `Reserva${order}`, icon: Lock, quantity: minus(quantity), tone: "negative" };
    case "RELEASE":
      return { title: `Liberação${order}`, icon: LockOpen, quantity: plus(quantity), tone: "positive" };
    case "COMMIT":
      return { title: `Venda${order}`, icon: ShoppingBag, quantity: minus(quantity), tone: "negative" };
    case "ADJUST":
      return quantity >= 0
        ? { title: "Entrada manual", icon: ArrowDownToLine, quantity: plus(quantity), tone: "positive" }
        : { title: "Saída manual", icon: ArrowUpFromLine, quantity: minus(-quantity), tone: "negative" };
  }
}

/** Mensagem para a falha ao salvar o ajuste. */
export function adjustErrorMessage(error: unknown) {
  if (isApiError(error)) {
    if (error.code === "insufficient_stock") {
      return "A quantidade passou do disponível, que mudou desde que a página abriu. Confira o saldo e tente de novo.";
    }
    if (error.status === 503) return "O estoque está ocupado agora. Tente de novo em instantes.";
  }
  return "Não foi possível salvar o ajuste. Tente de novo.";
}

/** Entrada (`restock`) ou saída (`write-off`), conforme o tipo. */
export function useAdjustStock() {
  const restock = useRestockStock();
  const writeOff = useWriteOffStock();
  return {
    adjust: (type: AdjustmentType, input: { productId: string; quantity: number }) =>
      (type === "entrada" ? restock : writeOff).mutateAsync(input),
    isPending: restock.isPending || writeOff.isPending,
    error: restock.error ?? writeOff.error,
    reset: () => {
      restock.reset();
      writeOff.reset();
    },
  };
}
