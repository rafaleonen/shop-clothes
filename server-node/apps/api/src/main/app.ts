import { randomUUID } from "node:crypto";
import Fastify from "fastify";
import cors from "@fastify/cors";
import helmet from "@fastify/helmet";
import {
  serializerCompiler,
  validatorCompiler,
  type ZodTypeProvider,
} from "fastify-type-provider-zod";
import type { Logger as PinoInstance } from "pino";
import type { Config } from "@/infrastructure/config/env";
import { registerErrors } from "./adapters/errors";
import { registerDocs } from "./adapters/docs";
import { registerRoutes } from "./adapters/routes";

export interface AppDeps {
  config: Config;
  pino: PinoInstance;
}

export async function buildApp({ config, pino }: AppDeps) {
  const app = Fastify({
    loggerInstance: pino, // Fastify 5: usa o nosso pino (e cria um logger filho por requisição)
    requestIdHeader: "x-request-id", // aceita o id vindo do cliente/proxy...
    genReqId: () => randomUUID(), // ...ou gera um
  }).withTypeProvider<ZodTypeProvider>();

  // Zod valida entrada e serializa saída (e alimenta o OpenAPI)
  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);

  await app.register(helmet, { contentSecurityPolicy: false }); // CSP desligada: a UI do Scalar usa scripts inline
  await app.register(cors, {
    origin: config.CORS_ORIGINS,
    credentials: true,
  });

  registerDocs(app);
  registerErrors(app);
  registerRoutes(app);

  return app;
}
