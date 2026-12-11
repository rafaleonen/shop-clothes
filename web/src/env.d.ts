interface ImportMetaEnv {
  /** URL base da API (qualquer stack sobe em `:8080`). */
  readonly VITE_API_URL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
