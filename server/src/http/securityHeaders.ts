import type { RequestHandler } from 'express';

const HSTS_SECONDS = 180 * 24 * 60 * 60;

/** The headers that matter for a JSON API. HSTS only in production, where there is HTTPS. */
export function securityHeaders({ hsts }: { hsts: boolean }): RequestHandler {
  return (_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer'); // conversation ids appear in URLs
    if (hsts) res.setHeader('Strict-Transport-Security', `max-age=${HSTS_SECONDS}`);
    next();
  };
}
