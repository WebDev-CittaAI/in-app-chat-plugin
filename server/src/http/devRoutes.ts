import { Router, type RequestHandler } from 'express';
import { DEV_TOKEN_SECONDS, DevUserSchema, type DevTokens } from '../identity/devTokens';
import { isLocalOrigin } from '../identity/origins';
import { ChatError } from '../utils/chatError';
import { parseInput } from '../utils/parseInput';

/** Stops a website open in the developer's browser from asking this computer for a token. */
export const localPagesOnly: RequestHandler = (req, _res, next) => {
  const { origin } = req.headers;
  next(origin === undefined || isLocalOrigin(origin) ? undefined : new ChatError('FORBIDDEN', 'Only for local pages'));
};

/** DEVELOPMENT ONLY: gives out a token for any test user. Mounted only when dev auth is on. */
export function devRoutes(tokens: DevTokens): Router {
  const router = Router();
  router.use(localPagesOnly);
  router.post('/tokens', (req, res) => {
    const user = parseInput(DevUserSchema, req.body);
    res.json({ data: { token: tokens.issue(user), expiresInSeconds: DEV_TOKEN_SECONDS } });
  });
  return router;
}
