import type { Clock } from "@/shared/clock";
import type { IdGenerator } from "@/shared/ids";
import type { Logger } from "@/shared/logger";
import type { Scheduler } from "@/shared/scheduler";
import { decideCharge, isUnavailableFor } from "./card-behavior";
import type { IdempotencyScope, InMemoryIdempotencyStore } from "./idempotency";
import type { InMemoryGatewayStore } from "./store";
import type {
  CreatePaymentInput,
  CreateRefundInput,
  Payment,
  Refund,
  WebhookNotifier,
} from "./types";

export type AcceptResult<T> =
  | { kind: "accepted"; resource: T; replayed: boolean }
  | { kind: "idempotency_conflict" }
  | { kind: "unavailable" };

export type RefundResult =
  | AcceptResult<Refund>
  | { kind: "payment_not_found" }
  | { kind: "payment_already_refunded" }
  | { kind: "amount_mismatch"; expectedCents: number };

export interface PaymentGatewayDeps {
  store: InMemoryGatewayStore;
  idempotency: InMemoryIdempotencyStore;
  scheduler: Scheduler;
  webhooks: WebhookNotifier;
  clock: Clock;
  ids: IdGenerator;
  logger: Logger;
  /** Tempo entre o 202 e o processamento. */
  processingDelayMs: number;
  /** Chance (0 a 1) de 503 aleatório em qualquer POST. */
  failureRate: number;
  random?: () => number;
}

/**
 * O simulador: aceita (202, `PENDING`), processa depois de `processingDelayMs` e avisa pelo
 * webhook. A decisão do resultado acontece no processamento, não no aceite.
 *
 * Tudo é síncrono até o aceite (um único processo, estado em memória): não há corrida entre
 * duas requisições com a mesma chave.
 */
export class PaymentGateway {
  private readonly random: () => number;

  constructor(private readonly deps: PaymentGatewayDeps) {
    this.random = deps.random ?? Math.random;
  }

  createPayment(
    key: string,
    input: CreatePaymentInput,
    traceparent?: string,
  ): AcceptResult<Payment> {
    const { store, idempotency } = this.deps;
    const fingerprint = JSON.stringify(input);
    const lookup = idempotency.lookup("payments", key, fingerprint);

    if (lookup.kind === "conflict") return { kind: "idempotency_conflict" };
    if (lookup.kind === "replay") {
      return { kind: "accepted", resource: this.mustFindPayment(lookup.resourceId), replayed: true };
    }

    const attempt = (lookup.kind === "retry" ? lookup.failedAttempts : 0) + 1;
    if (this.randomFailure() || isUnavailableFor(input.cardLast4, attempt)) {
      return this.unavailable("payments", key, fingerprint, attempt);
    }

    const payment: Payment = {
      id: this.deps.ids("pay"),
      orderId: input.orderId,
      status: "PENDING",
      amountCents: input.amountCents,
      createdAt: this.deps.clock.now().toISOString(),
    };
    store.savePayment(payment);
    idempotency.recordResource("payments", key, fingerprint, payment.id);
    this.deps.logger.info({ paymentId: payment.id, orderId: payment.orderId }, "payment.accepted");

    this.deps.scheduler.schedule(this.deps.processingDelayMs, () => {
      this.processPayment(payment.id, input.cardLast4, traceparent);
    });

    return { kind: "accepted", resource: payment, replayed: false };
  }

  createRefund(key: string, input: CreateRefundInput, traceparent?: string): RefundResult {
    const { store, idempotency } = this.deps;
    const fingerprint = JSON.stringify(input);
    const lookup = idempotency.lookup("refunds", key, fingerprint);

    if (lookup.kind === "conflict") return { kind: "idempotency_conflict" };
    if (lookup.kind === "replay") {
      return { kind: "accepted", resource: this.mustFindRefund(lookup.resourceId), replayed: true };
    }

    const payment = store.findPayment(input.paymentId);
    if (payment?.status !== "APPROVED") return { kind: "payment_not_found" };
    if (store.findRefundByPayment(payment.id)) return { kind: "payment_already_refunded" };
    if (input.amountCents !== payment.amountCents) {
      return { kind: "amount_mismatch", expectedCents: payment.amountCents };
    }

    const attempt = (lookup.kind === "retry" ? lookup.failedAttempts : 0) + 1;
    if (this.randomFailure()) return this.unavailable("refunds", key, fingerprint, attempt);

    const refund: Refund = {
      id: this.deps.ids("ref"),
      paymentId: payment.id,
      orderId: payment.orderId,
      status: "PENDING",
      amountCents: input.amountCents,
      createdAt: this.deps.clock.now().toISOString(),
    };
    store.saveRefund(refund);
    idempotency.recordResource("refunds", key, fingerprint, refund.id);
    this.deps.logger.info({ refundId: refund.id, paymentId: payment.id }, "refund.accepted");

    this.deps.scheduler.schedule(this.deps.processingDelayMs, () => {
      this.processRefund(refund.id, traceparent);
    });

    return { kind: "accepted", resource: refund, replayed: false };
  }

  findPayment(id: string): Payment | null {
    return this.deps.store.findPayment(id);
  }

  findRefund(id: string): Refund | null {
    return this.deps.store.findRefund(id);
  }

  private processPayment(paymentId: string, cardLast4: string, traceparent?: string): void {
    const pending = this.mustFindPayment(paymentId);
    const decision = decideCharge(cardLast4);
    const processed: Payment = {
      ...pending,
      ...decision,
      processedAt: this.deps.clock.now().toISOString(),
    };
    this.deps.store.savePayment(processed);
    this.deps.logger.info(
      { paymentId, orderId: processed.orderId, status: processed.status },
      "payment.processed",
    );

    this.deps.webhooks.send(
      {
        id: this.deps.ids("evt"),
        type: processed.status === "APPROVED" ? "payment.approved" : "payment.declined",
        occurredAt: processed.processedAt ?? processed.createdAt,
        data: processed,
      },
      traceparent,
    );
  }

  private processRefund(refundId: string, traceparent?: string): void {
    const pending = this.mustFindRefund(refundId);
    const processedAt = this.deps.clock.now().toISOString();
    const processed: Refund = { ...pending, status: "SUCCEEDED", processedAt };
    this.deps.store.saveRefund(processed);
    this.deps.logger.info({ refundId, paymentId: processed.paymentId }, "refund.processed");

    this.deps.webhooks.send(
      { id: this.deps.ids("evt"), type: "refund.succeeded", occurredAt: processedAt, data: processed },
      traceparent,
    );
  }

  private unavailable(
    scope: IdempotencyScope,
    key: string,
    fingerprint: string,
    attempt: number,
  ): { kind: "unavailable" } {
    this.deps.idempotency.recordFailure(scope, key, fingerprint);
    this.deps.logger.warn({ scope, idempotencyKey: key, attempt }, "gateway.unavailable");
    return { kind: "unavailable" };
  }

  private randomFailure(): boolean {
    return this.deps.failureRate > 0 && this.random() < this.deps.failureRate;
  }

  private mustFindPayment(id: string): Payment {
    const payment = this.deps.store.findPayment(id);
    if (!payment) throw new RangeError(`Pagamento ${id} sumiu do store`);
    return payment;
  }

  private mustFindRefund(id: string): Refund {
    const refund = this.deps.store.findRefund(id);
    if (!refund) throw new RangeError(`Estorno ${id} sumiu do store`);
    return refund;
  }
}
