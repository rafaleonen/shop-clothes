interface ImportMetaEnv {
  /** URL base da API (a api sobe em `:8080`). */
  readonly VITE_API_URL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
