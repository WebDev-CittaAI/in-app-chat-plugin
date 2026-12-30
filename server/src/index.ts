import 'dotenv/config';
import { startChatServer } from './chatServer';
import { loadConfig } from './config/env';
import { connectDatabase, disconnectDatabase } from './data/database';
import { setUpDevAuth } from './devAuth';
import { anyOf } from './identity/identity';
import { createShutdown } from './shutdown';
import { setUpSiteTokens } from './siteTokensSetup';

// One failed background task must not end everybody's chat, so it is logged. After an uncaught
// exception the process can't be trusted, so it stops and the host starts it again.
process.on('unhandledRejection', (reason) => console.error('[process] unhandled rejection:', reason));
process.on('uncaughtException', (err) => {
  console.error('[process] uncaught exception, stopping:', err);
  process.exit(1);
});

async function main(): Promise<void> {
  const config = loadConfig();
  await connectDatabase(config.mongoUrl);
  const devAuth = config.devAuthSecret ? await setUpDevAuth(config.devAuthSecret) : null;
  if (devAuth) console.warn('[start] DEVELOPMENT tokens are ON: anyone who can reach this server can sign in');
  const siteTokens = await setUpSiteTokens(config.masterKey);

  const verifier = anyOf([siteTokens, devAuth?.verifier].filter((v) => v != null));
  const server = await startChatServer({ config, verifier, addRoutes: devAuth?.addRoutes });
  console.log(`[start] chat server ready at ${server.url}`);

  const shutDown = createShutdown([() => server.close(), disconnectDatabase]);
  process.on('SIGTERM', shutDown);
  process.on('SIGINT', shutDown);
}

main().catch((err) => {
  console.error('[start] could not start:', err instanceof Error ? err.message : err);
  process.exit(1);
});
