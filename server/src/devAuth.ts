import type { Express } from 'express';
import { ensureSite } from './data/siteRepository';
import { devRoutes } from './http/devRoutes';
import { createDevTokens, type DevTokens } from './identity/devTokens';

/** Two sites, so site separation can be tried by hand. */
const DEMO_SITES = [
  { slug: 'demo-shop', name: 'Demo Shop', allowedOrigins: ['http://localhost:5173'] },
  { slug: 'demo-clinic', name: 'Demo Clinic', allowedOrigins: ['http://localhost:5174'] },
];

export type DevAuth = { verifier: DevTokens; addRoutes(app: Express): void };

/** DEVELOPMENT ONLY. config/env.ts decides whether a secret exists to call this with. */
export async function setUpDevAuth(secret: string): Promise<DevAuth> {
  await Promise.all(DEMO_SITES.map(ensureSite));
  const verifier = createDevTokens(secret);
  return { verifier, addRoutes: (app) => void app.use('/dev', devRoutes(verifier)) };
}
