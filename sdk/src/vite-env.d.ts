/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly SI_VIEWER_API_URL: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
