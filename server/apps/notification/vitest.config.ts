import { defineConfig } from "vitest/config";

const UNIT = "src/**/*.spec.ts";
const INTEGRATION = "**/*.int.spec.ts";

export default defineConfig({
  resolve: {
    tsconfigPaths: true,
  },
  test: {
    environment: "node",
    projects: [
      {
        extends: true,
        // "*.spec.ts" também casa com "*.int.spec.ts", então exclui explicitamente.
        test: { name: "unit", include: [UNIT], exclude: ["**/node_modules/**", INTEGRATION] },
      },
      {
        extends: true,
        test: { name: "integration", include: [`src/${INTEGRATION}`], testTimeout: 120_000, hookTimeout: 120_000 },
      },
    ],
  },
});
