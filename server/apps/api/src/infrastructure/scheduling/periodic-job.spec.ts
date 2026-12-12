import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SpyLogger } from "@test/fakes/spy-logger";
import { PeriodicJob } from "./periodic-job";

const INTERVAL_MS = 1000;

describe("PeriodicJob", () => {
  let logger: SpyLogger;
  let job: PeriodicJob | null;

  const startJob = (task: () => Promise<unknown>) => {
    job = new PeriodicJob(task, { name: "test-job", intervalMs: INTERVAL_MS }, logger);
    job.start();
    return job;
  };

  beforeEach(() => {
    vi.useFakeTimers();
    logger = new SpyLogger();
    job = null;
  });

  afterEach(async () => {
    await job?.stop();
    vi.useRealTimers();
  });

  it("roda ao iniciar e depois a cada intervalo, contado do fim da execução", async () => {
    const task = vi.fn(() => Promise.resolve());
    startJob(task);
    await vi.advanceTimersByTimeAsync(0);
    expect(task).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(INTERVAL_MS - 1);
    expect(task).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(task).toHaveBeenCalledTimes(2);
  });

  it("nunca roda duas ao mesmo tempo: a próxima espera a anterior terminar", async () => {
    let finish!: () => void;
    const task = vi.fn(() => new Promise<void>((resolve) => (finish = resolve)));
    startJob(task);

    await vi.advanceTimersByTimeAsync(5 * INTERVAL_MS);
    expect(task).toHaveBeenCalledTimes(1);

    finish();
    await vi.advanceTimersByTimeAsync(INTERVAL_MS);
    expect(task).toHaveBeenCalledTimes(2);
    finish();
  });

  it("exceção é logada e o loop continua no próximo intervalo", async () => {
    const task = vi
      .fn<() => Promise<void>>()
      .mockRejectedValueOnce(new Error("Postgres fora do ar"))
      .mockResolvedValue();
    startJob(task);
    await vi.advanceTimersByTimeAsync(0);

    expect(logger.entries).toContainEqual(
      expect.objectContaining({ level: "error", message: "job.failed" }),
    );
    await vi.advanceTimersByTimeAsync(INTERVAL_MS);
    expect(task).toHaveBeenCalledTimes(2);
  });

  it("stop() acorda a espera, aguarda a execução em andamento e não roda mais", async () => {
    let finish!: () => void;
    const task = vi.fn(() => new Promise<void>((resolve) => (finish = resolve)));
    startJob(task);
    await vi.advanceTimersByTimeAsync(0);

    let stopped = false;
    const stopping = job!.stop().then(() => (stopped = true));
    await vi.advanceTimersByTimeAsync(0);
    expect(stopped).toBe(false); // esperando a execução terminar

    finish();
    await stopping;
    await vi.advanceTimersByTimeAsync(10 * INTERVAL_MS);
    expect(task).toHaveBeenCalledTimes(1);
    expect(logger.entries.at(-1)).toMatchObject({ message: "job.stopped" });
    job = null;
  });
});
