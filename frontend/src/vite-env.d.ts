/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_API_BASE_URL?: string;
  readonly VITE_PUBLIC_APP_URL?: string;
  readonly VITE_OUTLET_NAME?: string;
  readonly VITE_OUTLET_ADDRESS?: string;
  readonly VITE_OUTLET_HOURS?: string;
  readonly VITE_OUTLET_WA_PHONE?: string;
  readonly VITE_OUTLET_WA_DISPLAY?: string;
  readonly VITE_OUTLET_OWNER_NAME?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
