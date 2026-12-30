import http from 'node:http';
import type { AddressInfo } from 'node:net';
import cors from 'cors';
import express, { type Express } from 'express';
import { Server } from 'socket.io';
import type { AppConfig } from './config/env';
import { MAX_PAYLOAD_BYTES } from './config/limits';
import { conversationRoutes } from './http/conversationRoutes';
import { jsonErrorHandler, notFound } from './http/errorHandler';
import { securityHeaders } from './http/securityHeaders';
import type { IdentityVerifier } from './identity/identity';
import { PresenceTracker } from './live/presence';
import { RateLimiter } from './live/rateLimiter';
import type { ChatServer as LiveServer } from './live/siteChannel';
import type { Runtime } from './services/siteContext';
import { registerSockets } from './socket/registerSockets';

type Options = {
  config: Pick<AppConfig, 'port' | 'host' | 'clientOrigins' | 'isProduction'>;
  verifier: IdentityVerifier;
  /** Extra routes, added before the "not found" answer. Used for the development-only ones. */
  addRoutes?: (app: Express) => void;
};

export type RunningChatServer = { url: string; close(): Promise<void> };

/** Starts HTTP and live messaging on one port. The database must already be connected. */
export async function startChatServer({ config, verifier, addRoutes }: Options): Promise<RunningChatServer> {
  const app = express();
  const httpServer = http.createServer(app);
  // Socket.IO's own "connection state recovery" stays off: it hands back rooms and missed events
  // before the new token is checked. Clients catch up with GET .../messages?after= instead.
  const io: LiveServer = new Server(httpServer, {
    cors: { origin: config.clientOrigins },
    maxHttpBufferSize: MAX_PAYLOAD_BYTES,
  });
  const runtime = { io, verifier, presence: new PresenceTracker(), rateLimiter: new RateLimiter() };

  addHttp(app, { config, runtime, addRoutes });
  registerSockets(runtime);
  await listen(httpServer, config);

  const { port } = httpServer.address() as AddressInfo;
  return {
    url: `http://localhost:${port}`,
    async close() {
      runtime.rateLimiter.stop();
      await io.close(); // disconnects every client and closes the HTTP server
    },
  };
}

type HttpParts = Pick<Options, 'config' | 'addRoutes'> & { runtime: Runtime };

function addHttp(app: Express, { config, runtime, addRoutes }: HttpParts): void {
  app.disable('x-powered-by');
  app.use(securityHeaders({ hsts: config.isProduction }));
  app.use(cors({ origin: config.clientOrigins }));
  app.use(express.json({ limit: MAX_PAYLOAD_BYTES }));
  app.get('/health', (_req, res) => void res.json({ data: { status: 'ok' } }));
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
