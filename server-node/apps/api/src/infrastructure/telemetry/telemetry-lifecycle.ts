/**
 * Ponte entre o instrumentation.ts (que sobe o SDK antes do app, via --import) e o server.ts
 * (que comanda o graceful shutdown). Os dois importam este módulo e recebem a mesma instância,
 * porque o cache de módulos ESM é um só no processo.
 *
 * Sem SDK (OTEL_SDK_DISABLED=true ou rodando sem --import), o shutdown não faz nada.
 */
let shutdown: () => Promise<void> = () => Promise.resolve();

export function setTelemetryShutdown(fn: () => Promise<void>): void {
  shutdown = fn;
}

/** Envia o que está nos buffers (spans, métricas, logs) e desliga o SDK. Chame por último. */
export function shutdownTelemetry(): Promise<void> {
  return shutdown();
}
