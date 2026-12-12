import { z } from "zod";
import {
  PaymentGatewayUnavailableError,
  PaymentRequestRejectedError,
} from "@/application/errors/payment-gateway.errors";
import type {
  ChargeRequest,
  PaymentAccepted,
  PaymentGateway,
  RefundRequest,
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

// Respostas 202 (contracts/payment.openapi.yaml v2): o recurso aceito. Num replay da mesma
// idempotency key pode vir já processado (APPROVED, DECLINED, SUCCEEDED): o resultado é do
// webhook, aqui só interessa a referência.
const acceptedSchema = z.object({ id: z.string().min(1) });

/**
 * Adaptador HTTP do PaymentGateway (fetch nativo). Só pede: o payment responde 202 e o
 * resultado chega pelo webhook.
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

  async charge(request: ChargeRequest): Promise<PaymentAccepted> {
    const body = await this.post("/payments", request.idempotencyKey, {
      orderId: request.orderId,
      amountCents: request.amountCents,
      cardLast4: request.cardLast4,
    });
    return { reference: parse(acceptedSchema, body, "POST /payments").id };
  }

  async refund(request: RefundRequest): Promise<PaymentAccepted> {
    const body = await this.post("/refunds", request.idempotencyKey, {
      paymentId: request.paymentReference,
      amountCents: request.amountCents,
    });
    return { reference: parse(acceptedSchema, body, "POST /refunds").id };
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
