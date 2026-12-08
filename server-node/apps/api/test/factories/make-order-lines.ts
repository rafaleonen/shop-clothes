import type { OrderItem } from "@/domain/entities/order-item.entity";
import { OrderLines } from "@/domain/value-objects/order-lines.vo";
import { expectRight } from "@test/helpers/either";
import { makeOrderItem } from "./make-order-item";

/** Linhas válidas (passam pelas regras de OrderLines.of). Padrão: um item. */
export function makeOrderLines(
  items: OrderItem[] = [makeOrderItem()],
): OrderLines {
  return expectRight(OrderLines.of(items));
}
