import { randomBytes } from 'node:crypto';
import path from 'node:path';
import type { Express } from 'express';
import { startChatServer } from '../src/chatServer';
import { connectDatabase, disconnectDatabase } from '../src/data/database';
import { createSite } from '../src/data/siteRepository';
import { localPagesOnly } from '../src/http/devRoutes';
import { createSecretBox } from '../src/identity/secretBox';
import { createSiteKey, createSiteTokens } from '../src/identity/siteTokens';
import { createShutdown } from '../src/shutdown';
import { startThrowawayMongo } from '../support/throwawayMongo';
import { signChatToken, type SiteKey } from './websiteBackend';

const DEFAULT_DEMO_PORT = 4100;
const MASTER_KEY_BYTES = 32;
const NOT_FOUND = 404;

/** A real website knows this from its own login. The demo has no login, so it is a fixed list. */
const PEOPLE = {
  asha: { site: 'demo-shop', id: 'asha', role: 'member', name: 'Asha' },
  ravi: { site: 'demo-shop', id: 'ravi', role: 'agent', name: 'Ravi' },
  outsider: { site: 'demo-clinic', id: 'ravi', role: 'agent', name: 'Outsider' },
} as const;

/** The part each website would have on its own backend: it signs a token for its own user. */
function addWebsiteBackends(app: Express, keys: Map<string, SiteKey>): void {
  app.get('/demo', (_req, res) => res.sendFile(path.join(__dirname, 'index.html')));
  app.get('/demo/clinic', (_req, res) => res.sendFile(path.join(__dirname, 'clinic.html')));
  app.post('/demo/tokens/:person', localPagesOnly, (req, res) => {
    const person = Object.entries(PEOPLE).find(([name]) => name === req.params.person)?.[1];
    if (!person) return void res.status(NOT_FOUND).json({ error: { code: 'NOT_FOUND', message: 'Nobody by that name' } });
    res.json({ token: signChatToken(person, keys.get(person.site)!) });
  });
}

/** Runs everything on this computer only, with new keys and an empty database each time. */
async function main(): Promise<void> {
  const port = Number(process.env.PORT) || DEFAULT_DEMO_PORT;
  const mongo = await startThrowawayMongo();
  await connectDatabase(mongo.urlFor('demo'));

  const box = createSecretBox(randomBytes(MASTER_KEY_BYTES));
  const keys = new Map<string, SiteKey>();
  for (const [slug, name] of [['demo-shop', 'Demo Shop'], ['demo-clinic', 'Demo Clinic']]) {
    const site = await createSite({ slug, name, allowedOrigins: [`http://localhost:${port}`] });
    keys.set(slug, await createSiteKey(box, site.id));
  }

  const server = await startChatServer({
    config: { port, host: '127.0.0.1', allowLocalOrigins: true, isProduction: false },
    verifier: createSiteTokens(box),
    addRoutes: (app) => addWebsiteBackends(app, keys),
  });
  console.log(`\n  Open ${server.url}/demo in your browser`);
  console.log('  Press Ctrl+C to stop. The demo database is deleted when it stops.\n');

  const shutDown = createShutdown([() => server.close(), disconnectDatabase, () => mongo.stop()]);
  process.on('SIGINT', shutDown);
  process.on('SIGTERM', shutDown);
}

main().catch((err) => {
  console.error('The demo could not start:', err instanceof Error ? err.message : err);
  process.exit(1);
});
