import type { Request, RequestHandler, Response } from 'express';
import { createSiteContext, type Runtime, type SiteContext } from '../services/siteContext';
import { signIn } from '../services/signIn';

const BEARER = /^Bearer (\S+)$/i;

type SiteHandler = (ctx: SiteContext, req: Request, res: Response) => Promise<void>;

async function authenticate(runtime: Runtime, req: Request): Promise<SiteContext> {
  const token = BEARER.exec(req.headers.authorization ?? '')?.[1];
  const { origin } = req.headers;
  return createSiteContext(runtime, await signIn(runtime.signInRules, { token, origin }));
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
