import { z } from "zod";
import {
  PaymentGatewayUnavailableError,
  PaymentRequestRejectedError,
} from "@/application/errors/payment-gateway.errors";
import type {
  ChargeRequest,
  ChargeResult,
  PaymentGateway,
  RefundRequest,
  RefundResult,
} from "@/application/ports/payment-gateway";
import { currentTraceHeaders } from "../telemetry/trace-context";

export interface HttpPaymentGatewayOptions {
  /** Base do serviço payment (ex.: http://localhost:8081). */
  baseUrl: string;
  /** Espera máxima por resposta. Estourou → indisponível (o retry chama de novo, mesma chave). */
  timeoutMs: number;
  /** Injetável nos testes. */
  fetch?: typeof fetch;
}

// Respostas 201, conforme contracts/payment.openapi.yaml.
const paymentSchema = z.discriminatedUnion("status", [
  z.object({ status: z.literal("APPROVED"), id: z.string().min(1), processedAt: z.iso.datetime() }),
  z.object({
    status: z.literal("DECLINED"),
    id: z.string().min(1),
    reason: z.string().min(1),
    processedAt: z.iso.datetime(),
  }),
]);
const refundSchema = z.object({ id: z.string().min(1), processedAt: z.iso.datetime() });

/**
 * Adaptador HTTP do PaymentGateway (fetch nativo).
 *
 * - `Idempotency-Key` em toda chamada; `traceparent` do span ativo, para o trace continuar no
 *   payment (o fetch não é auto-instrumentado: os headers vão à mão).
 * - Timeout, erro de rede, 5xx e 429 → PaymentGatewayUnavailableError (transitório).
 * - Outros 4xx → PaymentRequestRejectedError (repetir não resolve).
 * - Corpo fora do contrato → Error comum (bug de um dos lados).
 */
export class HttpPaymentGateway implements PaymentGateway {
  private readonly fetch: typeof fetch;

  constructor(private readonly options: HttpPaymentGatewayOptions) {
    this.fetch = options.fetch ?? globalThis.fetch;
  }

  async charge(request: ChargeRequest): Promise<ChargeResult> {
    const body = await this.post("/payments", request.idempotencyKey, {
      orderId: request.orderId,
      amountCents: request.amountCents,
      cardLast4: request.cardLast4,
    });
    const payment = parse(paymentSchema, body, "POST /payments");
    const processedAt = new Date(payment.processedAt);
    return payment.status === "APPROVED"
      ? { status: "approved", reference: payment.id, processedAt }
      : { status: "declined", reference: payment.id, reason: payment.reason, processedAt };
  }

  async refund(request: RefundRequest): Promise<RefundResult> {
    const body = await this.post("/refunds", request.idempotencyKey, {
      paymentId: request.paymentReference,
      amountCents: request.amountCents,
    });
    const refund = parse(refundSchema, body, "POST /refunds");
    return { reference: refund.id, processedAt: new Date(refund.processedAt) };
  }

  private async post(path: string, idempotencyKey: string, payload: object): Promise<unknown> {
    const operation = `POST ${path}`;
    let response: Response;
    try {
      response = await this.fetch(new URL(path, this.options.baseUrl), {
        method: "POST",
        headers: {
          ...currentTraceHeaders(),
          "content-type": "application/json",
          "idempotency-key": idempotencyKey,
        },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(this.options.timeoutMs),
      });
    } catch (cause) {
      // Rede (ECONNREFUSED, DNS) ou TimeoutError do AbortSignal.
      throw new PaymentGatewayUnavailableError(`${operation}: sem resposta do payment`, { cause });
    }

    if (response.status >= 500 || response.status === 429) {
      throw new PaymentGatewayUnavailableError(`${operation}: payment respondeu ${response.status}`);
    }
    if (response.status >= 400) {
      const detail = await response.text().catch(() => "");
      throw new PaymentRequestRejectedError(
        `${operation}: payment recusou a requisição (${response.status}) ${detail}`.trim(),
        response.status,
      );
    }
    try {
      return await response.json();
    } catch (cause) {
      throw new Error(`${operation}: resposta do payment não é JSON`, { cause });
    }
  }
}

function parse<T>(schema: z.ZodType<T>, body: unknown, operation: string): T {
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    throw new Error(`${operation}: resposta do payment fora do contrato`, { cause: parsed.error });
  }
  return parsed.data;
}
