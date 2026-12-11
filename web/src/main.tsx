import { QueryClientProvider } from "@tanstack/react-query";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { createBrowserRouter } from "react-router";
import { RouterProvider } from "react-router/dom";
import "./styles/globals.css";
import { Layout, type LayoutRouteHandle } from "./components/layout/layout";
import { Home } from "./pages/home";
import { queryClient } from "./shared/api";

const notFoundRoute = {
  path: "*",
  lazy: async () => ({
    Component: (await import("./pages/not-found")).NotFoundPage,
  }),
};

const router = createBrowserRouter([
  {
    element: <Layout />,
    children: [
      {
        index: true,
        element: <Home />,
        handle: { overlayHeader: true } satisfies LayoutRouteHandle,
      },
      {
        path: "/catalog",
        lazy: async () => ({
          Component: (await import("./pages/catalog")).CatalogPage,
        }),
      },
      {
        path: "/products/:id",
        lazy: async () => ({
          Component: (await import("./pages/product")).ProductPage,
        }),
      },
      {
        path: "/cart",
        lazy: async () => ({
          Component: (await import("./pages/cart")).CartPage,
        }),
      },
      {
        path: "/orders",
        lazy: async () => ({
          Component: (await import("./pages/orders")).OrdersPage,
        }),
      },
      notFoundRoute,
    ],
  },
  {
    path: "/admin",
    lazy: async () => ({
      Component: (await import("./components/layout/dashboard-layout"))
        .DashboardLayout,
    }),
    children: [
      {
        path: "orders",
        lazy: async () => ({
          Component: (await import("./pages/admin-orders")).AdminOrdersPage,
        }),
      },
      {
        path: "products",
        lazy: async () => ({
          Component: (await import("./pages/admin-products")).AdminProductsPage,
        }),
      },
      {
        path: "products/:id",
        lazy: async () => ({
          Component: (await import("./pages/admin-product-form"))
            .AdminProductFormPage,
        }),
      },
      {
        path: "stock",
        lazy: async () => ({
          Component: (await import("./pages/admin-stock")).AdminStockPage,
        }),
      },
      {
        path: "stock/entry",
        lazy: async () => ({
          Component: (await import("./pages/admin-stock-entry"))
            .AdminStockEntryPage,
        }),
      },
      {
        path: "stock/:id",
        lazy: async () => ({
          Component: (await import("./pages/admin-stock-adjust"))
            .AdminStockAdjustPage,
        }),
      },
      {
        path: "customers",
        lazy: async () => ({
          Component: (await import("./pages/admin-customers"))
            .AdminCustomersPage,
        }),
      },
      notFoundRoute,
    ],
  },
  {
    path: "/ui",
    lazy: async () => ({
      Component: (await import("./pages/design-system")).DesignSystemPage,
    }),
  },
]);

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  </StrictMode>,
);
