import { InMemoryIdempotencyStore } from "@/gateway/idempotency";
import { PaymentGateway } from "@/gateway/payment-gateway";
import { InMemoryGatewayStore } from "@/gateway/store";
import { FakeClock, ManualScheduler, SpyWebhookNotifier, sequentialIds, silentLogger } from "./fakes";

export const PROCESSING_DELAY_MS = 2000;

export function makeGateway(options: { failureRate?: number; random?: () => number } = {}) {
  const clock = new FakeClock();
  const scheduler = new ManualScheduler();
  const webhooks = new SpyWebhookNotifier();
  const gateway = new PaymentGateway({
    store: new InMemoryGatewayStore(),
    idempotency: new InMemoryIdempotencyStore(),
    scheduler,
    webhooks,
    clock,
    ids: sequentialIds(),
    logger: silentLogger,
    processingDelayMs: PROCESSING_DELAY_MS,
    failureRate: options.failureRate ?? 0,
    ...(options.random ? { random: options.random } : {}),
  });
  return { gateway, clock, scheduler, webhooks };
}
