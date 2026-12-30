import type { Request, RequestHandler, Response } from 'express';
import { createSiteContext, type Runtime, type SiteContext } from '../services/siteContext';
import { ChatError } from '../utils/chatError';

const BEARER = /^Bearer (\S+)$/i;

type SiteHandler = (ctx: SiteContext, req: Request, res: Response) => Promise<void>;

async function authenticate(runtime: Runtime, req: Request): Promise<SiteContext> {
  const token = BEARER.exec(req.headers.authorization ?? '')?.[1];
  const identity = token ? await runtime.verifier.verify(token) : null;
  if (!identity) throw new ChatError('UNAUTHORIZED', 'Sign in again');
  return createSiteContext(runtime, identity);
}

/**
 * Wraps a route so its handler only runs for a signed-in person, and is handed a context tied to
 * their site. Express 4 ignores rejected promises, so failures are passed on by hand.
 */
export const siteRoute =
  (runtime: Runtime) =>
  (handler: SiteHandler): RequestHandler =>
  (req, res, next) => {
    authenticate(runtime, req)
      .then((ctx) => {
        ctx.limit('rest');
        return handler(ctx, req, res);
      })
      .catch(next);
  };
