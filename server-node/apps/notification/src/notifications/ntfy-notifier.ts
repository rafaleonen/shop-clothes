import type { Notifier, SendResult } from "./notifier";
import type { OrderMessage } from "./order-messages";
import type { Recipient } from "./recipient-directory";

export const ntfyTopicOf = (phone: string) => `phone-${phone}`;

/**
 * Push no celular pelo ntfy: POST no tópico `phone-{phone}`, com o corpo em texto e
 * título, tags e prioridade nos headers. Resposta que não é 2xx → erro → retry.
 */
export class NtfyNotifier implements Notifier {
  readonly channel = "push";
  private readonly baseUrl: string;

  constructor(
    baseUrl: string,
    private readonly fetchFn: typeof fetch = fetch,
    private readonly timeoutMs = 10_000,
  ) {
    this.baseUrl = baseUrl.replace(/\/+$/, "");
  }

  async send(recipient: Recipient, message: OrderMessage): Promise<SendResult> {
    if (recipient.phone === null) return "skipped";

    const response = await this.fetchFn(`${this.baseUrl}/${ntfyTopicOf(recipient.phone)}`, {
      method: "POST",
      body: message.body,
      headers: {
        // Headers HTTP são ASCII: o ntfy aceita título com acento em RFC 2047.
        Title: encodeHeader(message.title),
        Tags: message.tags.join(","),
        Priority: String(message.priority),
      },
      signal: AbortSignal.timeout(this.timeoutMs),
    });
    if (!response.ok) {
      throw new Error(`ntfy respondeu ${response.status} ${response.statusText}`);
    }
    return "sent";
  }
}

/** RFC 2047 (`=?UTF-8?B?...?=`) quando há caractere fora do ASCII. */
export function encodeHeader(value: string): string {
  // eslint-disable-next-line no-control-regex
  if (/^[\x00-\x7F]*$/.test(value)) return value;
  return `=?UTF-8?B?${Buffer.from(value, "utf8").toString("base64")}?=`;
}
