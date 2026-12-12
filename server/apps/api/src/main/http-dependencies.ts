import type { OrderStatusHistoryReader } from "@/application/ports/order-status-history-reader";
import type { StockMovementReader } from "@/application/ports/stock-movement-reader";
import type { StockOverviewReader } from "@/application/ports/stock-overview-reader";
import type { Clock } from "@/application/ports/clock";
import { noOrderMetrics, type OrderMetrics } from "@/application/ports/order-metrics";
import type { Hasher } from "@/application/ports/hasher";
import type { IdGenerator } from "@/application/ports/id-generator";
import type { Logger } from "@/application/ports/logger";
import type { Store } from "@/application/ports/store";
import type { RefreshTokenGenerator } from "@/application/ports/refresh-token-generator";
import type { TokenGenerator } from "@/application/ports/token-generator";
import type { Repositories, UnitOfWork } from "@/application/ports/unit-of-work";
import { AddCartItem } from "@/application/use-cases/cart/add-cart-item.use-case";
import { ChangeCartItemQuantity } from "@/application/use-cases/cart/change-cart-item-quantity.use-case";
import { ClearCart } from "@/application/use-cases/cart/clear-cart.use-case";
import { LoadCart } from "@/application/use-cases/cart/load-cart.use-case";
import { RemoveCartItem } from "@/application/use-cases/cart/remove-cart-item.use-case";
import { CreateCategory } from "@/application/use-cases/category/create-category.use-case";
import { DeleteCategory } from "@/application/use-cases/category/delete-category.use-case";
import { LoadCategories } from "@/application/use-cases/category/load-categories.use-case";
import { LoadCategoryById } from "@/application/use-cases/category/load-category-by-id.use-case";
import { LoadCategoryBySlug } from "@/application/use-cases/category/load-category-by-slug.use-case";
import { UpdateCategory } from "@/application/use-cases/category/update-category.use-case";
import { LoadOrderById } from "@/application/use-cases/order/load-order-by-id.use-case";
import { MarkOrderPaid } from "@/application/use-cases/order/mark-order-paid.use-case";
import { MarkOrderPaymentFailed } from "@/application/use-cases/order/mark-order-payment-failed.use-case";
import { MarkOrderRefunded } from "@/application/use-cases/order/mark-order-refunded.use-case";
import { LoadOrderStatusHistory } from "@/application/use-cases/order/load-order-status-history.use-case";
import { LoadOrders } from "@/application/use-cases/order/load-orders.use-case";
import { ShipOrder } from "@/application/use-cases/order/ship-order.use-case";
import { PlaceOrder } from "@/application/use-cases/order/place-order.use-case";
import { ApplyPaymentWebhook } from "@/application/use-cases/payment/apply-payment-webhook.use-case";
import { CreateProduct } from "@/application/use-cases/product/create-product.use-case";
import { LoadProductById } from "@/application/use-cases/product/load-product-by-id.use-case";
import { LoadProductBySku } from "@/application/use-cases/product/load-product-by-sku.use-case";
import { LoadProducts } from "@/application/use-cases/product/load-products.use-case";
import { UpdateProduct } from "@/application/use-cases/product/update-product.use-case";
import { UploadImage } from "@/application/use-cases/product/upload-image.use-case";
import { UploadProductImage } from "@/application/use-cases/product/upload-product-image.use-case";
import { Login } from "@/application/use-cases/sessions/login.use-case";
import { Logout } from "@/application/use-cases/sessions/logout.use-case";
import { RefreshSession } from "@/application/use-cases/sessions/refresh-session.use-case";
import { SessionIssuer } from "@/application/use-cases/sessions/session-issuer";
import { Signup } from "@/application/use-cases/sessions/signup.use-case";
import { LoadStock } from "@/application/use-cases/stock/load-stock.use-case";
import { LoadStockByProduct } from "@/application/use-cases/stock/load-stock-by-product.use-case";
import { LoadStockByProducts } from "@/application/use-cases/stock/load-stock-by-products.use-case";
import { LoadStockMovements } from "@/application/use-cases/stock/load-stock-movements.use-case";
import { RestockProduct } from "@/application/use-cases/stock/restock-product.use-case";
import { RestockProducts } from "@/application/use-cases/stock/restock-products.use-case";
import { WriteOffStock } from "@/application/use-cases/stock/write-off-stock.use-case";
import { ChangeUserPassword } from "@/application/use-cases/user/change-user-password.use-case";
import { CreateUser } from "@/application/use-cases/user/create-user.use-case";
import { LoadUserByEmail } from "@/application/use-cases/user/load-user-by-email.use-case";
import { LoadUserById } from "@/application/use-cases/user/load-user-by-id.use-case";
import { LoadUsers } from "@/application/use-cases/user/load-users.use-case";
import { UpdateUser } from "@/application/use-cases/user/update-user.use-case";
import type { CartRepository } from "@/domain/repositories/cart.repository";
import { CategoryHierarchyService } from "@/domain/services/category-hierarchy.service";
import { OrderPricingService } from "@/domain/services/order-pricing.service";
import { StockAllocationService } from "@/domain/services/stock-allocation.service";
import { CartController } from "@/presentation/controllers/cart.controller";
import { CategoryController } from "@/presentation/controllers/category.controller";
import { OrderController } from "@/presentation/controllers/order.controller";
import { PaymentWebhookController } from "@/presentation/controllers/payment-webhook.controller";
import { ProductController } from "@/presentation/controllers/product.controller";
import { ProductImageController } from "@/presentation/controllers/product-image.controller";
import { SessionController } from "@/presentation/controllers/session.controller";
import { StockController } from "@/presentation/controllers/stock.controller";
import { UserController } from "@/presentation/controllers/user.controller";
import { HttpOnlyCookie } from "@/presentation/cookie/http-only-cookie";
import {
  makeAuthenticate,
  type AuthenticateHook,
} from "@/presentation/plugins/authenticate";

/** O que as rotas recebem: controllers prontos e os hooks de autenticação por audience. */
export interface HttpDependencies {
  authenticate: { store: AuthenticateHook; admin: AuthenticateHook };
  controllers: {
    categories: CategoryController;
    products: ProductController;
    /** Upload de imagem de produto (`POST /products/:id/image` e `POST /product/images`). */
    productImages: ProductImageController;
    orders: OrderController;
    stock: StockController;
    carts: CartController;
    users: UserController;
    sessions: SessionController;
    /** Notificações do gateway de pagamento (`POST /webhooks/payments`). */
    paymentWebhooks: PaymentWebhookController;
  };
}

export interface HttpDependenciesInput {
  repositories: Repositories;
  /** Carrinhos (Redis): fora da UnitOfWork do Postgres. */
  carts: CartRepository;
  /** Leitura do extrato de estoque (não é repositório de agregado). */
  stockMovements: StockMovementReader;
  /** Listagem do estoque com o produto, para o painel (não é repositório de agregado). */
  stockOverview: StockOverviewReader;
  /** Leitura do histórico de status dos pedidos (não é repositório de agregado). */
  orderStatusHistory: OrderStatusHistoryReader;
  /** Para os casos de uso que gravam mais de um agregado (ex.: produto + saldo de estoque). */
  unitOfWork: UnitOfWork;
  idGenerator: IdGenerator;
  /** Imagens de produto (S3). */
  store: Store;
  /** Tamanho máximo da imagem de produto, conferido em stream. */
  productImageMaxBytes: number;
  tokens: TokenGenerator;
  hasher: Hasher;
  clock: Clock;
  /** Para as transições do pedido aplicadas pelo webhook de pagamento. */
  logger: Logger;
  /** Métricas de negócio do pedido (checkout e transições pelo HTTP). Padrão: nenhuma. */
  orderMetrics?: OrderMetrics;
  refreshTokenGenerator: RefreshTokenGenerator;
  /** Vida do refresh token: no banco e no `maxAge` do cookie. */
  refreshTokenTtlSeconds: number;
  /** Cookie só por HTTPS. Desligado em dev/test (http://localhost). */
  secureCookies: boolean;
}

/**
 * Monta casos de uso e controllers a partir das portas. Separado do composition-root (que cria
 * as conexões) para os testes de rota usarem a mesma montagem com repositórios em memória.
 */
export function createHttpDependencies({
  repositories,
  carts,
  stockMovements,
  stockOverview,
  orderStatusHistory,
  unitOfWork,
  idGenerator,
  store,
  productImageMaxBytes,
  tokens,
  hasher,
  clock,
  logger,
  orderMetrics = noOrderMetrics,
  refreshTokenGenerator,
  refreshTokenTtlSeconds,
  secureCookies,
}: HttpDependenciesInput): HttpDependencies {
  const { categories, products, orders, stock, users, refreshTokens } = repositories;
  const refreshTokenTtlMs = refreshTokenTtlSeconds * 1000;

  const createUser = new CreateUser(users, idGenerator, hasher, clock);
  // Transições do pedido pelo webhook de pagamento: mesmos casos de uso dos consumers do worker.
  const transitions = { unitOfWork, clock, logger, metrics: orderMetrics };
  const allocation = new StockAllocationService();
  const sessionIssuer = new SessionIssuer(
    refreshTokens,
    refreshTokenGenerator,
    tokens,
    idGenerator,
    clock,
    refreshTokenTtlMs,
  );
  // Um cookie por audience, com path na própria rota: só refresh e logout o recebem.
  const refreshCookie = (aud: "store" | "admin") =>
    new HttpOnlyCookie({
      name: `${aud}_refresh_token`,
      path: `/sessions/${aud}`,
      maxAgeSeconds: refreshTokenTtlSeconds,
      secure: secureCookies,
    });

  return {
    authenticate: {
      store: makeAuthenticate(tokens, "store"),
      admin: makeAuthenticate(tokens, "admin"),
    },
    controllers: {
      categories: new CategoryController({
        create: new CreateCategory(categories, idGenerator),
        update: new UpdateCategory(categories, new CategoryHierarchyService()),
        delete: new DeleteCategory(categories),
        list: new LoadCategories(categories),
        findById: new LoadCategoryById(categories),
        findBySlug: new LoadCategoryBySlug(categories),
      }),
      products: new ProductController({
        create: new CreateProduct(unitOfWork, idGenerator, clock),
        update: new UpdateProduct(products, categories, clock),
        list: new LoadProducts(products),
        findById: new LoadProductById(products, stock),
        findBySku: new LoadProductBySku(products, stock),
      }),
      productImages: new ProductImageController({
        upload: new UploadProductImage(products, store, idGenerator, clock, productImageMaxBytes),
        uploadStandalone: new UploadImage(store, idGenerator, productImageMaxBytes),
      }),
      orders: new OrderController({
        place: new PlaceOrder({
          carts,
          products,
          orders,
          idempotencyKeys: repositories.idempotencyKeys,
          unitOfWork,
          pricing: new OrderPricingService(),
          allocation,
          idGenerator,
          clock,
          metrics: orderMetrics,
        }),
        list: new LoadOrders(orders),
        findById: new LoadOrderById(orders),
        history: new LoadOrderStatusHistory(orders, orderStatusHistory),
        ship: new ShipOrder(transitions, orders),
      }),
      stock: new StockController({
        load: new LoadStock(stockOverview),
        findByProduct: new LoadStockByProduct(stock),
        findByProducts: new LoadStockByProducts(stock),
        movements: new LoadStockMovements(stock, stockMovements),
        restock: new RestockProduct(unitOfWork, clock),
        restockBatch: new RestockProducts(unitOfWork, clock),
        writeOff: new WriteOffStock(unitOfWork, clock),
      }),
      carts: new CartController({
        load: new LoadCart(carts),
        add: new AddCartItem(carts, products),
        changeQuantity: new ChangeCartItemQuantity(carts),
        remove: new RemoveCartItem(carts),
        clear: new ClearCart(carts),
      }),
      users: new UserController({
        list: new LoadUsers(users),
        findById: new LoadUserById(users),
        findByEmail: new LoadUserByEmail(users),
        update: new UpdateUser(users, clock),
        changePassword: new ChangeUserPassword(users, hasher, clock),
      }),
      sessions: new SessionController(
        {
          login: new Login(users, hasher, sessionIssuer),
          signup: new Signup(createUser, sessionIssuer),
          refresh: new RefreshSession(
            refreshTokens,
            users,
            refreshTokenGenerator,
            tokens,
            idGenerator,
            clock,
            refreshTokenTtlMs,
          ),
          logout: new Logout(refreshTokens, refreshTokenGenerator, clock),
        },
        { store: refreshCookie("store"), admin: refreshCookie("admin") },
      ),
      paymentWebhooks: new PaymentWebhookController(
        new ApplyPaymentWebhook(
          new MarkOrderPaid(transitions, allocation),
          new MarkOrderPaymentFailed(transitions),
          new MarkOrderRefunded(transitions),
        ),
      ),
    },
  };
}
