const BASE = (import.meta.env.BASE_URL || '/').replace(/\/?$/, '/');

/**
 * Resolves a public or unbundled asset path against Vite's configured base URL.
 * Produces `/...` for standard dev/dist builds and `./...` for standalone `html/` builds.
 */
export function assetUrl(relativePath: string): string {
  return `${BASE}${relativePath.replace(/^\/+/, '')}`;
}
