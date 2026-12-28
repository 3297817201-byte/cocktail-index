const RAW_BASE = import.meta.env.BASE_URL || '/';

/** Always ends with a trailing slash: '/' locally or '/cocktail-index/' on GitHub Pages */
export const BASE_URL = RAW_BASE.endsWith('/') ? RAW_BASE : `${RAW_BASE}/`;

/** Leading-slash prefix without trailing slash: '' locally or '/cocktail-index' on GitHub Pages */
export const BASE_PATH = BASE_URL === '/' ? '' : BASE_URL.slice(0, -1);

/**
 * Resolve any public static asset path against Vite's BASE_URL so both
 * local '/' and subpath '/cocktail-index/' deployments resolve with zero 404s.
 */
export function assetUrl(path: string): string {
  if (!path) return path;
  if (/^(https?:|data:|blob:)/i.test(path)) return path;
  if (BASE_PATH && (path === BASE_PATH || path.startsWith(`${BASE_PATH}/`))) {
    return path;
  }
  const clean = path.replace(/^\/+/, '');
  return `${BASE_URL}${clean}`;
}
