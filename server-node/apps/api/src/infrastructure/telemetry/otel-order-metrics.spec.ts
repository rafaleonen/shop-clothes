import { metrics } from "@opentelemetry/api";
import {
  AggregationTemporality,
  InMemoryMetricExporter,
  MeterProvider,
  PeriodicExportingMetricReader,
  type MetricData,
} from "@opentelemetry/sdk-metrics";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { OrderStatusEnum } from "@/domain/enums/order.enums";
import { OtelOrderMetrics } from "./otel-order-metrics";

const PLACED_AT = new Date("2026-12-10T15:00:00Z");
const after = (seconds: number) => new Date(PLACED_AT.getTime() + seconds * 1000);

describe("OtelOrderMetrics", () => {
  let exporter: InMemoryMetricExporter;
  let reader: PeriodicExportingMetricReader;

  beforeEach(() => {
    exporter = new InMemoryMetricExporter(AggregationTemporality.CUMULATIVE);
    reader = new PeriodicExportingMetricReader({ exporter, exportIntervalMillis: 60_000 });
    metrics.setGlobalMeterProvider(new MeterProvider({ readers: [reader] }));
  });

  afterEach(async () => {
    await reader.shutdown();
    metrics.disable();
  });

  const collect = async (): Promise<MetricData[]> => {
    await reader.forceFlush();
    return exporter.getMetrics().flatMap((rm) => rm.scopeMetrics.flatMap((sm) => sm.metrics));
  };
  const find = (all: MetricData[], name: string) => {
    const metric = all.find((m) => m.descriptor.name === name);
    if (!metric) throw new Error(`métrica ${name} não exportada`);
    return metric;
  };

  it("conta por status e mede o tempo desde o checkout (o PENDING só conta)", async () => {
    const sut = new OtelOrderMetrics();

    sut.statusChanged({ status: OrderStatusEnum.Pending, placedAt: PLACED_AT, occurredAt: PLACED_AT });
    sut.statusChanged({ status: OrderStatusEnum.Paid, placedAt: PLACED_AT, occurredAt: after(2) });
    sut.statusChanged({ status: OrderStatusEnum.Delivered, placedAt: PLACED_AT, occurredAt: after(240) });

    const all = await collect();
    const counts = find(all, "shop.order.status_changes").dataPoints.map((p) => [
      p.attributes["order.status"],
      p.value,
    ]);
    expect(counts).toEqual([
      ["PENDING", 1],
      ["PAID", 1],
      ["DELIVERED", 1],
    ]);

    const durations = find(all, "shop.order.time_since_placed").dataPoints.map((p) => [
      p.attributes["order.status"],
      (p.value as { sum: number }).sum,
    ]);
    expect(durations).toEqual([
      ["PAID", 2],
      ["DELIVERED", 240],
    ]);
  });

  it("relógios fora de sincronia (fato antes do checkout) → 0, nunca negativo", async () => {
    new OtelOrderMetrics().statusChanged({
      status: OrderStatusEnum.Paid,
      placedAt: PLACED_AT,
      occurredAt: after(-1),
    });

    const point = find(await collect(), "shop.order.time_since_placed").dataPoints[0];
    expect((point?.value as { sum: number }).sum).toBe(0);
  });
});
