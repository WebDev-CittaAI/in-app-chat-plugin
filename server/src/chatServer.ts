import http from 'node:http';
import type { AddressInfo } from 'node:net';
import type { Express } from 'express';
import { createChatApp } from './chatApp';
import type { AppConfig } from './config/env';
import type { IdentityVerifier } from './identity/identity';
import { startRechecking } from './socket/closeSwitchedOff';

/**
 * CORS lets any page READ replies, and that is on purpose. The browser asks its CORS question
 * without a token, so at that point nobody knows which site it is about. The real check is in
 * services/signIn.ts: the address must belong to the site that signed the token, and it runs
 * before anything happens. No cookies are used, so a page without a token gets nothing, and a
 * wrongly set up website sees a clear error instead of a silent browser failure.
 */
const ANY_ORIGIN = { origin: '*' };

type Options = {
  config: Pick<AppConfig, 'port' | 'host' | 'allowLocalOrigins' | 'isProduction'>;
  verifier: IdentityVerifier;
  /** How often to look for switched-off keys and sites. Tests make it short. */
  recheckEveryMs?: number;
  /** Extra routes, added before the "not found" answer. Used for the development-only ones. */
  addRoutes?: (app: Express) => void;
};

export type RunningChatServer = { url: string; close(): Promise<void> };

/** The chat as a server of its own, for several sites. The database must already be connected. */
export async function startChatServer(options: Options): Promise<RunningChatServer> {
  const { config, verifier, addRoutes } = options;
  const { app, io, stop } = createChatApp({
    signInRules: { verifier, allowLocalOrigins: config.allowLocalOrigins },
    cors: ANY_ORIGIN,
    hasHsts: config.isProduction,
    addRoutes,
  });
  const httpServer = http.createServer(app);
  io.attach(httpServer);
  const stopRechecking = startRechecking(io, options.recheckEveryMs);
  await listen(httpServer, config);

  const { port } = httpServer.address() as AddressInfo;
  return {
    url: `http://localhost:${port}`,
    async close() {
      stopRechecking();
      stop();
      await io.close(); // disconnects every client and closes the HTTP server
    },
  };
}

function listen(server: http.Server, { port, host }: Pick<AppConfig, 'port' | 'host'>): Promise<void> {
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, host, () => {
      server.off('error', reject);
      resolve();
    });
  });
}
