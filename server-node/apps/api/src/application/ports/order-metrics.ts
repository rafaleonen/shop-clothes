import type { OrderStatus } from "@/domain/enums/order.enums";

/** Uma mudança de status já gravada (depois do commit). */
export interface OrderStatusChangedMetric {
  /** Status em que o pedido entrou (`PENDING` no checkout). */
  status: OrderStatus;
  /** Quando o pedido foi feito: a base do "tempo desde o checkout". */
  placedAt: Date;
  /** Hora do fato da transição (a mesma de `paidAt`, `deliveredAt`...). */
  occurredAt: Date;
}

/**
 * Métricas de negócio do pedido: pedidos por minuto, taxa de recusa do pagamento e tempo até a
 * entrega saem todas desta chamada. Só é chamada depois do commit e só quando o status mudou
 * de fato (nem duplicata nem `already_applied`), para uma reentrega não contar duas vezes.
 *
 * Porta em `application` para os casos de uso não conhecerem o OpenTelemetry; o adaptador está em
 * `infrastructure/telemetry/otel-order-metrics.ts`.
 */
export interface OrderMetrics {
  statusChanged(change: OrderStatusChangedMetric): void;
}

/** Sem métricas: o padrão quando ninguém liga um adaptador (testes, export do OpenAPI). */
export const noOrderMetrics: OrderMetrics = {
  statusChanged: () => undefined,
};
