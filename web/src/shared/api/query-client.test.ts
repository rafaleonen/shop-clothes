// @vitest-environment node
import { describe, expect, it } from "vitest";
import { ApiError } from "./api-error";
import { queryClient } from "./query-client";

const retry = queryClient.getDefaultOptions().queries?.retry as (
  failureCount: number,
  error: Error,
) => boolean;

describe("queryClient: retry", () => {
  it("não repete erro 4xx", () => {
    for (const status of [400, 401, 404, 409, 422]) {
      expect(retry(0, new ApiError(status, {}))).toBe(false);
    }
  });

  it("repete 5xx e erro de rede até 2 vezes", () => {
    expect(retry(0, new ApiError(503, {}))).toBe(true);
    expect(retry(1, new TypeError("fetch failed"))).toBe(true);
    expect(retry(2, new ApiError(500, {}))).toBe(false);
  });
});
