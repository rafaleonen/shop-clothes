import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { createBrowserRouter } from "react-router";
import { RouterProvider } from "react-router/dom";
import "./styles/globals.css";
import { App } from "./App";

const router = createBrowserRouter([
  { path: "/", element: <App /> },
  {
    path: "/ui",
    lazy: async () => ({
      Component: (await import("./pages/design-system")).DesignSystemPage,
    }),
  },
]);

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <RouterProvider router={router} />
  </StrictMode>,
);
