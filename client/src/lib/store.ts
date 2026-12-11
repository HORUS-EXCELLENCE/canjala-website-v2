export const DEFAULT_STORE_APP_URL = "https://loja.canjala.com";

/**
 * Base URL of the store application.
 * Configurable through VITE_STORE_APP_URL (see .env.example); falls back to the production store.
 */
export const STORE_APP_URL = (
  import.meta.env.VITE_STORE_APP_URL?.trim() || DEFAULT_STORE_APP_URL
).replace(/\/+$/, "");

export interface StoreProduct {
  id: number;
  name: string;
  full_cover: string;
  price: string;
  qty_in_stock: number;
  type: string;
  slug?: string | null;
}

/**
 * Builds an absolute URL inside the store app, e.g. getStoreUrl("product/130").
 */
export function getStoreUrl(path = ""): string {
  const normalizedPath = path.replace(/^\/+/, "");
  return normalizedPath ? `${STORE_APP_URL}/${normalizedPath}` : STORE_APP_URL;
}

/**
 * Product page URL: prefers the product slug when available and falls back to its id,
 * e.g. https://loja.canjala.com/product/130.
 */
export function getProductUrl(product: Pick<StoreProduct, "id" | "slug">): string {
  const identifier = product.slug?.trim() || String(product.id);
  return getStoreUrl(`product/${encodeURIComponent(identifier)}`);
}
