import { randomBytes } from 'node:crypto';
import path from 'node:path';
import { startChatServer } from '../src/chatServer';
import { connectDatabase, disconnectDatabase } from '../src/data/database';
import { setUpDevAuth } from '../src/devAuth';
import { createShutdown } from '../src/shutdown';
import { startThrowawayMongo } from '../support/throwawayMongo';

const DEFAULT_DEMO_PORT = 4100;
const SECRET_BYTES = 32;

/** Runs everything on this computer only, with a new secret and an empty database each time. */
async function main(): Promise<void> {
  const mongo = await startThrowawayMongo();
  await connectDatabase(mongo.urlFor('demo'));
  const { verifier, addRoutes } = await setUpDevAuth(randomBytes(SECRET_BYTES).toString('hex'));
  const server = await startChatServer({
    config: {
      port: Number(process.env.PORT) || DEFAULT_DEMO_PORT,
      host: '127.0.0.1',
      clientOrigins: [],
      isProduction: false,
    },
    verifier,
    addRoutes: (app) => {
      addRoutes(app);
      app.get('/demo', (_req, res) => res.sendFile(path.join(__dirname, 'index.html')));
    },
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
