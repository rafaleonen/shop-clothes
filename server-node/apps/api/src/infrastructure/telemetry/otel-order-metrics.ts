import { metrics, type Counter, type Histogram } from "@opentelemetry/api";
import type { OrderMetrics, OrderStatusChangedMetric } from "@/application/ports/order-metrics";
import { OrderStatusEnum } from "@/domain/enums/order.enums";

const SCOPE = "shop-clothes.api.orders";

/**
 * Métricas de negócio do pedido no OpenTelemetry (exportadas por OTLP para o Prometheus do
 * otel-lgtm, com `.` → `_` e o sufixo da unidade):
 *
 * - `shop.order.status_changes` (counter, atributo `order.status`): uma por transição aplicada.
 *   Pedidos/min = taxa do `PENDING`; taxa de recusa = `PAYMENT_FAILED` / (`PAID` + `PAYMENT_FAILED`).
 * - `shop.order.time_since_placed` (histograma, segundos, atributo `order.status`): do checkout
 *   até a transição, pela hora do fato. Tempo até a entrega = o de `DELIVERED`. O `PENDING` (sempre
 *   0) não entra.
 *
 * Crie depois do SDK iniciado (no composition root), como os outros instrumentos.
 */
export class OtelOrderMetrics implements OrderMetrics {
  private readonly changes: Counter;
  private readonly sincePlaced: Histogram;

  constructor() {
    const meter = metrics.getMeter(SCOPE);
    this.changes = meter.createCounter("shop.order.status_changes", {
      description: "Transições de status de pedido aplicadas (o checkout conta como PENDING).",
    });
    this.sincePlaced = meter.createHistogram("shop.order.time_since_placed", {
      description: "Tempo do checkout até a transição, pela hora do fato.",
      unit: "s",
      advice: {
        // De segundos (pagamento) a minutos (a entrega do simulador leva de 3 a 5 min).
        explicitBucketBoundaries: [
          0.5, 1, 2, 5, 10, 30, 60, 120, 180, 240, 300, 360, 480, 600, 900, 1800, 3600,
        ],
      },
    });
  }

  statusChanged({ status, placedAt, occurredAt }: OrderStatusChangedMetric): void {
    const attributes = { "order.status": status };
    this.changes.add(1, attributes);
    if (status === OrderStatusEnum.Pending) return;
    // Relógios diferentes (gateway, delivery) podem dar um valor levemente negativo.
    const seconds = Math.max(0, (occurredAt.getTime() - placedAt.getTime()) / 1000);
    this.sincePlaced.record(seconds, attributes);
  }
}
