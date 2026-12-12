import type { FastifyPluginAsyncZod } from "fastify-type-provider-zod";
import { z } from "zod";

export const healthRoutes: FastifyPluginAsyncZod = async (app) => {
  app.get(
    "/health",
    {
      schema: {
        tags: ["system"],
        summary: "Liveness probe",
        response: {
          200: z.object({ status: z.literal("ok"), uptime: z.number() }),
        },
      },
    },
    async () => ({ status: "ok" as const, uptime: process.uptime() }),
  );
};
