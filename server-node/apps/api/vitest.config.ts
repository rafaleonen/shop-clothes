import { defineConfig } from "vitest/config";

const UNIT = "**/*.spec.ts";
const INTEGRATION = "**/*.int.spec.ts";
const E2E = "**/*.e2e.spec.ts";

export default defineConfig({
  resolve: {
    tsconfigPaths: true,
  },
  test: {
    environment: "node",
    projects: [
      {
        extends: true,
        test: {
          name: "unit",
          include: [`src/${UNIT}`, `test/${UNIT}`],
          // "*.spec.ts" também casa com int/e2e, então exclui explicitamente
          exclude: ["**/node_modules/**", INTEGRATION, E2E],
        },
      },
      {
        extends: true,
        test: {
          name: "integration",
          include: [`src/${INTEGRATION}`, `test/${INTEGRATION}`],
        },
      },
      {
        extends: true,
        test: {
          name: "e2e",
          include: [`src/${E2E}`, `test/${E2E}`],
          fileParallelism: false,
        },
      },
    ],
  },
});
