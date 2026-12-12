// @ts-check
import js from "@eslint/js";
import { defineConfig, globalIgnores } from "eslint/config";
import tseslint from "typescript-eslint";

export default defineConfig(
  globalIgnores(["dist/", "coverage/", "drizzle/"]),

  // ---- Base: todo o código TypeScript, com regras que usam o type-checker ----
  {
    files: ["**/*.ts"],
    extends: [
      js.configs.recommended,
      tseslint.configs.strictTypeChecked,
      tseslint.configs.stylisticTypeChecked,
    ],
    languageOptions: {
      parserOptions: {
        // Usa o tsconfig.json; arquivos fora do "include" (ex.: vitest.config.ts) caem no projeto padrão.
        projectService: { allowDefaultProject: ["*.config.ts"] },
        tsconfigRootDir: import.meta.dirname,
      },
    },
    linterOptions: {
      reportUnusedDisableDirectives: "error",
    },
    rules: {
      // Imports só de tipo viram `import type` (somem no build e deixam a intenção clara).
      "@typescript-eslint/consistent-type-imports": [
        "error",
        { fixStyle: "inline-type-imports" },
      ],
      "@typescript-eslint/no-import-type-side-effects": "error",

      // `_` no início marca parâmetro/variável ignorado de propósito.
      "@typescript-eslint/no-unused-vars": [
        "error",
        {
          argsIgnorePattern: "^_",
          varsIgnorePattern: "^_",
          caughtErrorsIgnorePattern: "^_",
        },
      ],

      // Números em template string são comuns e seguros (mensagens de erro, logs).
      "@typescript-eslint/restrict-template-expressions": [
        "error",
        { allowNumber: true },
      ],

      // `() => expect(...)` e `() => fn()` são idiomáticos; só exige chaves em funções com corpo.
      "@typescript-eslint/no-confusing-void-expression": [
        "error",
        { ignoreArrowShorthand: true },
      ],

      // Handlers e plugins do Fastify são `async` por contrato, mesmo sem await.
      // Promises esquecidas continuam cobertas por no-floating-promises (strictTypeChecked).
      "@typescript-eslint/require-await": "off",

      eqeqeq: ["error", "always"],
      "no-console": "error", // use o logger (pino)
    },
  },

  // ---- Testes: mais flexíveis ----
  {
    files: ["**/*.spec.ts", "test/**/*.ts"],
    rules: {
      "@typescript-eslint/no-non-null-assertion": "off",
      "@typescript-eslint/unbound-method": "off", // expect(obj.metodo) é comum
    },
  },
);
