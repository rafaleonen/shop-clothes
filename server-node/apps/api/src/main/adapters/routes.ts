import { categoryRoutes } from "@/presentation/routes/category.routes";
import { healthRoutes } from "@/presentation/routes/health.routes";
import { sessionRoutes } from "@/presentation/routes/session.routes";
import { userRoutes } from "@/presentation/routes/user.routes";
import type { HttpDependencies } from "@/main/http-dependencies";
import type { App } from "@/main/types";

export function registerRoutes(app: App, { authenticate, controllers }: HttpDependencies) {
  app.register(healthRoutes);
  app.register(categoryRoutes, {
    controller: controllers.categories,
    authenticateAdmin: authenticate.admin,
  });
  app.register(sessionRoutes, { controller: controllers.sessions });
  app.register(userRoutes, {
    controller: controllers.users,
    authenticateStore: authenticate.store,
    authenticateAdmin: authenticate.admin,
  });
}
