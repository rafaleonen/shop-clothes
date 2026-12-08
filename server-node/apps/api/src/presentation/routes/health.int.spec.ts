import { describe, it, expect, afterAll } from "vitest";
import pino from "pino";
import { buildApp } from "@/main/app";
import { loadConfig } from "@/infrastructure/config/env";

describe("GET /health", () => {
  const config = loadConfig({ NODE_ENV: "test", LOG_LEVEL: "silent" });
  const appPromise = buildApp({ config, pino: pino({ level: "silent" }) });
  afterAll(async () => (await appPromise).close());

  it("responde 200 com status ok", async () => {
    const app = await appPromise;
    const res = await app.inject({ method: "GET", url: "/health" });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ status: "ok" });
  });

  it("expõe o OpenAPI com a rota", async () => {
    const app = await appPromise;
    expect(app.swagger().paths).toHaveProperty("/health");
  });
});
