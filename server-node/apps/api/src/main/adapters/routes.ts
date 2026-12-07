import { healthRoutes } from "@/presentation/routes/health.routes";
import type { App } from "@/main/types";

export function registerRoutes(app: App) {
  app.register(healthRoutes);
}
