import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { LockTimeoutError } from "@/application/errors/lock-timeout.error";
import type { App } from "@/main/types";
import { makeTestApp } from "@test/helpers/make-test-app";

describe("error handler global", () => {
  let app: App;

  beforeEach(async () => {
    app = await makeTestApp();
    app.get("/test/lock-timeout", () => Promise.reject(new LockTimeoutError()));
    app.get("/test/bug", () => Promise.reject(new RangeError("bug")));
  });

  afterEach(() => app.close());

  it("LockTimeoutError → 503 com Retry-After (repetir é seguro)", async () => {
    const res = await app.inject({ method: "GET", url: "/test/lock-timeout" });

    expect(res.statusCode).toBe(503);
    expect(res.headers["retry-after"]).toBe("1");
    expect(res.json()).toMatchObject({ code: "LOCK_TIMEOUT" });
  });

  it("qualquer outra exceção → 500 genérico", async () => {
    const res = await app.inject({ method: "GET", url: "/test/bug" });

    expect(res.statusCode).toBe(500);
    expect(res.json()).toEqual({ code: "INTERNAL_ERROR", message: "Internal Error." });
  });
});
