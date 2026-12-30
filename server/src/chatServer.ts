import http from 'node:http';
import type { AddressInfo } from 'node:net';
import cors from 'cors';
import express, { type Express } from 'express';
import { Server } from 'socket.io';
import type { AppConfig } from './config/env';
import { MAX_PAYLOAD_BYTES } from './config/limits';
import { conversationRoutes } from './http/conversationRoutes';
import { jsonErrorHandler, notFound } from './http/errorHandler';
import { serveScript } from './http/scriptRoute';
import { securityHeaders } from './http/securityHeaders';
import type { IdentityVerifier } from './identity/identity';
import { PresenceTracker } from './live/presence';
import { RateLimiter } from './live/rateLimiter';
import type { ChatServer as LiveServer } from './live/siteChannel';
import type { Runtime } from './services/siteContext';
import { startRechecking } from './socket/closeSwitchedOff';
import { registerSockets } from './socket/registerSockets';

const PREFLIGHT_CACHE_SECONDS = 600;

/**
 * CORS lets any page READ replies, and that is on purpose. The browser asks its CORS question
 * without a token, so at that point nobody knows which site it is about. The real check is in
 * services/signIn.ts: the address must belong to the site that signed the token, and it runs
 * before anything happens. No cookies are used, so a page without a token gets nothing, and a
 * wrongly set up website sees a clear error instead of a silent browser failure.
 */
const OPEN_CORS = {
  origin: '*',
  methods: ['GET', 'POST', 'PUT'],
  allowedHeaders: ['Authorization', 'Content-Type'],
  exposedHeaders: ['Retry-After'],
  maxAge: PREFLIGHT_CACHE_SECONDS,
};

type Options = {
  config: Pick<AppConfig, 'port' | 'host' | 'allowLocalOrigins' | 'isProduction'>;
  verifier: IdentityVerifier;
  /** How often to look for switched-off keys and sites. Tests make it short. */
  recheckEveryMs?: number;
  /** Extra routes, added before the "not found" answer. Used for the development-only ones. */
  addRoutes?: (app: Express) => void;
};

export type RunningChatServer = { url: string; close(): Promise<void> };

/** Starts HTTP and live messaging on one port. The database must already be connected. */
export async function startChatServer(options: Options): Promise<RunningChatServer> {
  const { config, verifier, addRoutes } = options;
  const app = express();
  const httpServer = http.createServer(app);
  // Socket.IO's own "connection state recovery" stays off: it hands back rooms and missed events
  // before the new token is checked. Clients catch up with GET .../messages?after= instead.
  const io: LiveServer = new Server(httpServer, {
    cors: OPEN_CORS,
    maxHttpBufferSize: MAX_PAYLOAD_BYTES,
  });
  const signInRules = { verifier, allowLocalOrigins: config.allowLocalOrigins };
  const runtime = { io, signInRules, presence: new PresenceTracker(), rateLimiter: new RateLimiter() };

  addHttp(app, { config, runtime, addRoutes });
  registerSockets(runtime);
  const stopRechecking = startRechecking(io, options.recheckEveryMs);
  await listen(httpServer, config);

  const { port } = httpServer.address() as AddressInfo;
  return {
    url: `http://localhost:${port}`,
    async close() {
      stopRechecking();
      runtime.rateLimiter.stop();
      await io.close(); // disconnects every client and closes the HTTP server
    },
  };
}

type HttpParts = Pick<Options, 'config' | 'addRoutes'> & { runtime: Runtime };

function addHttp(app: Express, { config, runtime, addRoutes }: HttpParts): void {
  app.disable('x-powered-by');
  app.use(securityHeaders({ hsts: config.isProduction }));
  app.use(cors(OPEN_CORS));
  app.use(express.json({ limit: MAX_PAYLOAD_BYTES }));
  app.get('/health', (_req, res) => void res.json({ data: { status: 'ok' } }));
  for (const name of ['widget.js', 'inbox.js'] as const) app.get(`/${name}`, serveScript(name));
  app.use('/v1/conversations', conversationRoutes(runtime));
  addRoutes?.(app);
  app.use(notFound);
  app.use(jsonErrorHandler);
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
