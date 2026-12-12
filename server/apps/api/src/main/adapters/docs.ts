import type { App } from "@/main/types";
import swagger from "@fastify/swagger";
import scalar from "@scalar/fastify-api-reference";
import { jsonSchemaTransform } from "fastify-type-provider-zod";

/**
 * Corpo das rotas de upload de imagem, **só para a documentação**. Essas rotas não têm `body` no
 * schema: o validador Zod não lê multipart, e o arquivo chega em stream pelo @fastify/multipart.
 * O transform abaixo injeta este JSON Schema na spec, sem passar pela validação.
 */
const imageUploadBody = {
  type: "object",
  required: ["file"],
  properties: {
    file: {
      type: "string",
      format: "binary",
      description: "A imagem: webp, png ou jpeg, até 5 MiB (PRODUCT_IMAGE_MAX_BYTES).",
    },
  },
};

/** Converte os schemas Zod em JSON Schema e documenta o corpo das rotas multipart. */
const transform: typeof jsonSchemaTransform = (input) => {
  const output = jsonSchemaTransform(input);
  const consumes = (input.schema as { consumes?: string[] } | undefined)?.consumes;
  if (consumes?.includes("multipart/form-data")) {
    output.schema = { ...output.schema, body: imageUploadBody };
  }
  return output;
};

export function registerDocs(app: App) {
  app.register(swagger, {
    openapi: {
      openapi: "3.1.0",
      info: { title: "Shop Clothes API", version: "0.1.0" },
      tags: [
        { name: "system", description: "Saúde do serviço" },
        { name: "categories", description: "Árvore de categorias do catálogo" },
        { name: "products", description: "Catálogo de produtos" },
        { name: "stock", description: "Saldo e ajustes de estoque (painel)" },
        { name: "cart", description: "Carrinho do usuário logado" },
        { name: "orders", description: "Checkout e acompanhamento de pedidos" },
        { name: "sessions", description: "Login, cadastro, refresh e logout" },
        { name: "users", description: "Perfil e consulta de usuários" },
      ],
      components: {
        securitySchemes: {
          bearerAuth: { type: "http", scheme: "bearer", bearerFormat: "JWT" },
        },
      },
    },
    transform, // Zod → JSON Schema/OpenAPI, mais o corpo das rotas multipart
  });

  // A própria spec, para o web gerar o cliente; fora do documento (`hide`).
  app.get("/openapi.json", { schema: { hide: true } }, () => app.swagger());

  app.register(scalar, {
    routePrefix: "/docs",
    configuration: { theme: "deepSpace" },
  });
}
