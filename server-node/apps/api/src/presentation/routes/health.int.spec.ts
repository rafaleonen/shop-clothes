import { describe, it, expect, afterAll } from "vitest";
import { makeTestApp } from "@test/helpers/make-test-app";

describe("GET /health", () => {
  const appPromise = makeTestApp();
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
