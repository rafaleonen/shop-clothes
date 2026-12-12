import { describe, expect, it } from "vitest";
import type { WebhookEvent } from "@/gateway/types";
import { ManualScheduler, silentLogger } from "@/test-support/fakes";
import { WebhookSender } from "./webhook-sender";

const URL = "http://api.test/webhooks/payments";
const TRACEPARENT = "00-0af7651916cd43dd8448eb211c80319c-b7ad6b7169203331-01";

const event: WebhookEvent = {
  id: "evt_1",
  type: "payment.approved",
  occurredAt: "2026-01-01T10:00:02.000Z",
  data: {
    id: "pay_1",
    orderId: "0193a000-0000-7000-8000-0000000000aa",
    status: "APPROVED",
    amountCents: 14900,
    createdAt: "2026-01-01T10:00:00.000Z",
    processedAt: "2026-01-01T10:00:02.000Z",
  },
};

type Outcome = number | Error;

/** fetch falso: responde cada chamada com o próximo status (ou lança o erro) e grava as chamadas. */
function fakeFetch(outcomes: Outcome[]) {
  const calls: { url: string; init: RequestInit }[] = [];
  const fn = (url: string, init?: RequestInit): Promise<Response> => {
    calls.push({ url, init: init ?? {} });
    const outcome = outcomes.shift() ?? 200;
    if (outcome instanceof Error) return Promise.reject(outcome);
    return Promise.resolve(new Response(null, { status: outcome }));
  };
  return { fetch: fn as typeof fetch, calls };
}

function makeSender(outcomes: Outcome[], retryDelaysMs = [1000, 5000, 30000]) {
  const scheduler = new ManualScheduler();
  const { fetch, calls } = fakeFetch(outcomes);
  const sender = new WebhookSender({ url: URL, timeoutMs: 3000, retryDelaysMs, scheduler, logger: silentLogger, fetch });
  return { sender, scheduler, calls };
}

const header = (init: RequestInit, name: string) => (init.headers as Record<string, string>)[name];

describe("WebhookSender", () => {
  it("send não bloqueia: só agenda a primeira tentativa", () => {
    const { sender, scheduler, calls } = makeSender([200]);

    sender.send(event);

    expect(scheduler.delays).toEqual([0]);
    expect(calls).toEqual([]);
  });

  it("2xx na primeira tentativa: um POST com o evento e os headers, sem retry", async () => {
    const { sender, scheduler, calls } = makeSender([204]);

    sender.send(event, TRACEPARENT);
    await scheduler.runAll();

    expect(calls).toHaveLength(1);
    const { url, init } = calls[0]!;
    expect(url).toBe(URL);
    expect(init.method).toBe("POST");
    expect(JSON.parse(init.body as string)).toEqual(event);
    expect(header(init, "content-type")).toBe("application/json");
    expect(header(init, "webhook-id")).toBe("evt_1");
    expect(header(init, "webhook-attempt")).toBe("1");
    expect(header(init, "traceparent")).toBe(TRACEPARENT);
    expect(init.signal).toBeInstanceOf(AbortSignal);
  });

  it("sem traceparent: o header não vai", async () => {
    const { sender, scheduler, calls } = makeSender([200]);

    sender.send(event);
    await scheduler.runAll();

    expect(header(calls[0]!.init, "traceparent")).toBeUndefined();
  });

  it("5xx, erro de rede e timeout: tenta de novo seguindo os atrasos até um 2xx", async () => {
    const timeout = new DOMException("The operation was aborted due to timeout", "TimeoutError");
    const { sender, scheduler, calls } = makeSender([500, new TypeError("fetch failed"), timeout, 200]);

    sender.send(event);
    const delays: number[] = [];
    while (scheduler.tasks.length > 0) delays.push(await scheduler.runNext());

    expect(delays).toEqual([0, 1000, 5000, 30000]);
    expect(calls.map((c) => header(c.init, "webhook-attempt"))).toEqual(["1", "2", "3", "4"]);
    expect(calls.every((c) => header(c.init, "webhook-id") === "evt_1")).toBe(true);
  });

  it("4xx também é retry (só 2xx confirma a entrega)", async () => {
    const { sender, scheduler, calls } = makeSender([404, 200]);

    sender.send(event);
    await scheduler.runAll();

    expect(calls).toHaveLength(2);
  });

  it("esgotou as tentativas: desiste, sem agendar mais nada", async () => {
    const { sender, scheduler, calls } = makeSender([500, 500, 500], [10, 20]);

    sender.send(event);
    await scheduler.runAll();

    expect(calls).toHaveLength(3);
    expect(scheduler.tasks).toEqual([]);
  });

  it("lista de atrasos vazia: uma tentativa só", async () => {
    const { sender, scheduler, calls } = makeSender([500], []);

    sender.send(event);
    await scheduler.runAll();

    expect(calls).toHaveLength(1);
  });
});
