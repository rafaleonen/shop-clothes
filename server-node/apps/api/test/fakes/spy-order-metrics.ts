import type { OrderMetrics, OrderStatusChangedMetric } from "@/application/ports/order-metrics";

/** Guarda cada `statusChanged` em `changes`, na ordem. */
export class SpyOrderMetrics implements OrderMetrics {
  readonly changes: OrderStatusChangedMetric[] = [];

  statusChanged(change: OrderStatusChangedMetric): void {
    this.changes.push(change);
  }
}
