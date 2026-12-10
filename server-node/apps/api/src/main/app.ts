import { randomUUID } from "node:crypto";
import Fastify from "fastify";
import cors from "@fastify/cors";
import helmet from "@fastify/helmet";
import cookie from "@fastify/cookie";
import multipart from "@fastify/multipart";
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
import type { HttpDependencies } from "./http-dependencies";

export interface AppDeps {
  config: Config;
  pino: PinoInstance;
  http: HttpDependencies;
}

export async function buildApp({ config, pino, http }: AppDeps) {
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

  await app.register(cookie); // request.cookies e reply.setCookie (refresh token no HttpOnlyCookie)

  // multipart/form-data em stream (request.file()): upload da imagem do produto. Um arquivo por
  // requisição. O limite de tamanho de verdade é do caso de uso (conta os bytes e cancela o
  // upload); este, um byte acima, só garante que o multipart nunca corte o arquivo antes.
  await app.register(multipart, {
    limits: { files: 1, fileSize: config.PRODUCT_IMAGE_MAX_BYTES + 1 },
  });

  registerDocs(app);
  registerErrors(app);
  registerRoutes(app, http);

  return app;
}
