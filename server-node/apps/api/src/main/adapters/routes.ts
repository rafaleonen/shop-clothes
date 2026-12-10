import { cartRoutes } from "@/presentation/routes/cart.routes";
import { categoryRoutes } from "@/presentation/routes/category.routes";
import { healthRoutes } from "@/presentation/routes/health.routes";
import { orderRoutes } from "@/presentation/routes/order.routes";
import { paymentWebhookRoutes } from "@/presentation/routes/payment-webhook.routes";
import { productRoutes } from "@/presentation/routes/product.routes";
import { productImageRoutes } from "@/presentation/routes/product-image.routes";
import { sessionRoutes } from "@/presentation/routes/session.routes";
import { stockRoutes } from "@/presentation/routes/stock.routes";
import { userRoutes } from "@/presentation/routes/user.routes";
import type { HttpDependencies } from "@/main/http-dependencies";
import type { App } from "@/main/types";

export function registerRoutes(app: App, { authenticate, controllers }: HttpDependencies) {
  app.register(healthRoutes);
  app.register(categoryRoutes, {
    controller: controllers.categories,
    authenticateAdmin: authenticate.admin,
  });
  app.register(productRoutes, {
    controller: controllers.products,
    authenticateAdmin: authenticate.admin,
  });
  app.register(productImageRoutes, {
    controller: controllers.productImages,
    authenticateAdmin: authenticate.admin,
  });
  app.register(stockRoutes, {
    controller: controllers.stock,
    authenticateAdmin: authenticate.admin,
  });
  app.register(cartRoutes, {
    controller: controllers.carts,
    authenticateStore: authenticate.store,
  });
  app.register(orderRoutes, {
    controller: controllers.orders,
    authenticateStore: authenticate.store,
    authenticateAdmin: authenticate.admin,
  });
  app.register(sessionRoutes, { controller: controllers.sessions });
  app.register(paymentWebhookRoutes, { controller: controllers.paymentWebhooks });
  app.register(userRoutes, {
    controller: controllers.users,
    authenticateStore: authenticate.store,
    authenticateAdmin: authenticate.admin,
  });
}
