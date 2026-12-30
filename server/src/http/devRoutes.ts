import { Router } from 'express';
import { DEV_TOKEN_SECONDS, DevUserSchema, type DevTokens } from '../identity/devTokens';
import { parseInput } from '../utils/parseInput';

/** DEVELOPMENT ONLY: gives out a token for any test user. Mounted only when dev auth is on. */
export function devRoutes(tokens: DevTokens): Router {
  const router = Router();
  router.post('/tokens', (req, res) => {
    const user = parseInput(DevUserSchema, req.body);
    res.json({ data: { token: tokens.issue(user), expiresInSeconds: DEV_TOKEN_SECONDS } });
  });
  return router;
}
