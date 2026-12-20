import * as path from 'path';

/**
 * Endereço do app no desktop. Com file:// a raiz é a do disco: "/assets/..." e "/siges_logo.png" não abrem
 * e a origem vira "null", recusada pelo CORS dos workers (ver ALLOWED_ORIGINS nos wrangler.toml).
 */
export const APP_SCHEME = 'app';
export const APP_HOST = 'siges';
export const APP_URL = `${APP_SCHEME}://${APP_HOST}/`;

/**
 * Arquivo de dist que responde a uma URL do app. Rota sem extensão ("/", "/app") abre o index.html.
 * null = fora do app ou fora de dist.
 */
export function resolveAppFile(requestUrl: string, distDir: string): string | null {
  let pathname: string;
  try {
    const url = new URL(requestUrl);
    if (url.host !== APP_HOST) return null;
    pathname = decodeURIComponent(url.pathname);
  } catch {
    return null;
  }
  if (pathname.includes('\0')) return null;
  const file = path.resolve(distDir, `.${pathname}`);
  const relative = path.relative(distDir, file);
  if (relative.startsWith('..') || path.isAbsolute(relative)) return null;
  return path.extname(file) ? file : path.join(distDir, 'index.html');
}
