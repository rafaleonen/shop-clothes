import type { Transporter } from "nodemailer";
import type { Notifier, SendResult } from "./notifier";
import type { OrderMessage } from "./order-messages";
import type { Recipient } from "./recipient-directory";

/** E-mail pelo SMTP (Mailpit em dev). O transporter é criado uma vez no worker e injetado. */
export class EmailNotifier implements Notifier {
  readonly channel = "email";

  constructor(
    private readonly transporter: Pick<Transporter, "sendMail">,
    private readonly from: string,
  ) {}

  async send(recipient: Recipient, message: OrderMessage): Promise<SendResult> {
    await this.transporter.sendMail({
      from: this.from,
      to: { name: recipient.name, address: recipient.email },
      subject: message.title,
      text: message.body,
      html: toHtml(message),
    });
    return "sent";
  }
}

function toHtml(message: OrderMessage): string {
  const paragraphs = message.body
    .split("\n")
    .filter((line) => line.trim() !== "")
    .map((line) => `<p>${escapeHtml(line)}</p>`)
    .join("\n");
  return `<h2>${escapeHtml(message.title)}</h2>\n${paragraphs}`;
}

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}
