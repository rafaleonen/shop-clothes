import { describe, expect, it, vi } from "vitest";
import { ana } from "@/test-support/fakes";
import { encodeHeader, NtfyNotifier } from "./ntfy-notifier";
import type { OrderMessage } from "./order-messages";

const message: OrderMessage = {
  title: "Pedido #0193a000 entregue",
  body: "Olá, Ana!\nO pedido foi entregue.",
  tags: ["package", "tada"],
  priority: 3,
};

function fetchReturning(status: number) {
  return vi.fn<typeof fetch>().mockResolvedValue(new Response(null, { status }));
}

describe("NtfyNotifier", () => {
  it("POST no tópico phone-{phone}, com título, tags e prioridade nos headers", async () => {
    const fetchFn = fetchReturning(200);

    await expect(new NtfyNotifier("http://ntfy:80/", fetchFn).send(ana, message)).resolves.toBe("sent");

    const [url, init] = fetchFn.mock.calls[0]!;
    expect(url).toBe("http://ntfy:80/phone-5511900000001");
    expect(init).toMatchObject({
      method: "POST",
      body: message.body,
      headers: { Title: message.title, Tags: "package,tada", Priority: "3" },
    });
  });

  it("sem telefone: não chama o ntfy", async () => {
    const fetchFn = fetchReturning(200);

    await expect(new NtfyNotifier("http://ntfy", fetchFn).send({ ...ana, phone: null }, message)).resolves.toBe(
      "skipped",
    );
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it("resposta não 2xx → erro (retry)", async () => {
    await expect(new NtfyNotifier("http://ntfy", fetchReturning(503)).send(ana, message)).rejects.toThrow("503");
  });
});

describe("encodeHeader", () => {
  it("ASCII fica igual; acento vira RFC 2047", () => {
    expect(encodeHeader("Pedido entregue")).toBe("Pedido entregue");
    expect(encodeHeader("Falha na entrega")).toBe("Falha na entrega");
    expect(encodeHeader("Estorno concluído")).toBe(
      `=?UTF-8?B?${Buffer.from("Estorno concluído").toString("base64")}?=`,
    );
  });
});
