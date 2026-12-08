import type { App } from "@/main/types";
import swagger from "@fastify/swagger";
import scalar from "@scalar/fastify-api-reference";
import { jsonSchemaTransform } from "fastify-type-provider-zod";

export function registerDocs(app: App) {
  app.register(swagger, {
    openapi: {
      openapi: "3.1.0",
      info: { title: "Shop Clothes API", version: "0.1.0" },
      tags: [{ name: "system", description: "Saúde do serviço" }],
      components: {
        securitySchemes: {
          bearerAuth: { type: "http", scheme: "bearer", bearerFormat: "JWT" },
        },
      },
    },
    transform: jsonSchemaTransform, // converte os schemas Zod das rotas em JSON Schema/OpenAPI
  });

  app.get("/openai.json", () => app.swagger());

  app.register(scalar, {
    routePrefix: "/docs",
    configuration: { theme: "deepSpace" },
  });
}
