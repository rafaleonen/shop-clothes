import type { App } from "@/main/types";
import swagger from "@fastify/swagger";
import scalar from "@scalar/fastify-api-reference";
import { jsonSchemaTransform } from "fastify-type-provider-zod";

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
    transform: jsonSchemaTransform, // converte os schemas Zod das rotas em JSON Schema/OpenAPI
  });

  // A própria spec, para o web gerar o cliente; fora do documento (`hide`).
  app.get("/openapi.json", { schema: { hide: true } }, () => app.swagger());

  app.register(scalar, {
    routePrefix: "/docs",
    configuration: { theme: "deepSpace" },
  });
}
