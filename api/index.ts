import type { IncomingMessage, ServerResponse } from 'http';
import { handleAuthRoute, handleHealthRoute } from '../server/authService.ts';
import { handleSkuRoute } from '../server/skuService.ts';

function resolvePathname(req: IncomingMessage): string {
  const rawUrl = req.url || '/';
  try {
    const parsed = new URL(rawUrl, 'http://localhost');
    return parsed.pathname.replace(/\/+$/, '') || '/';
  } catch {
    return rawUrl.split('?')[0].replace(/\/+$/, '') || '/';
  }
}

export default async function handler(
  req: IncomingMessage & { body?: unknown },
  res: ServerResponse
): Promise<void> {
  try {
    const pathname = resolvePathname(req);

    if (pathname === '/api/health' && (req.method || 'GET').toUpperCase() === 'GET') {
      await handleHealthRoute(req, res);
      return;
    }

    if (pathname.startsWith('/api/auth')) {
      const handled = await handleAuthRoute(req, res, pathname);
      if (handled) return;
    }

    if (pathname === '/api/sku' || pathname.startsWith('/api/sku/')) {
      const handled = await handleSkuRoute(req, res, pathname);
      if (handled) return;
    }

    res.statusCode = 404;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    res.end(
      JSON.stringify({
        success: false,
        message: 'Endpoint API tidak ditemukan.',
      })
    );
  } catch (err) {
    console.error('[Vercel API Handler] Unexpected error:', err);
    if (!res.headersSent) {
      res.statusCode = 500;
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader('Cache-Control', 'no-store');
      res.end(
        JSON.stringify({
          success: false,
          message: 'Terjadi kesalahan pada server autentikasi.',
        })
      );
    }
  }
}
